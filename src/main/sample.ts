import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Plan, Scene, Study } from '@shared/lesson'
import { DEFAULT_OPTIONS } from '@shared/options'
import type { Project } from '@shared/project'
import { STEPS } from '@shared/project'
import { enqueueReady } from './jobs'
import { paths } from './pipeline/produce'
import { writeJson } from './projects'
import { getSettings } from './settings'

/**
 * A finished script that ships with the app. It shows what a remade lesson
 * looks like before Claude is connected, teaches how to use the app well, and
 * lets the release build test voice, drawing and encoding on a real Mac.
 *
 * Figures: Ebbinghaus (1885) savings; Roediger & Karpicke (2006), experiment 1.
 */
type Draft = { [K in Scene['type']]: Omit<Extract<Scene, { type: K }>, 'id' | 'beats'> & { beats: Partial<Scene['beats'][number]>[] } }[Scene['type']]

const chapters: { title: string; goal: string; scenes: Draft[] }[] = [
  {
    title: 'Unutma eğrisi',
    goal: 'Yeni öğrenilenin ne kadar hızlı silindiğini görmek',
    scenes: [
      {
        type: 'title',
        kicker: 'Örnek ders',
        title: 'Öğrendiğini neden unutursun?',
        subtitle: 'Ve unutmamak için ne yapabilirsin?',
        beats: [
          { say: 'Dün izlediğin bir dersten bugün ne kadarını hatırlıyorsun?', show: ['title'] },
          { say: 'Dürüst cevap çoğu zaman şudur: sandığından çok daha azını. Bu derste nedenini görecek ve çözümünü öğreneceksin.', show: ['subtitle'] }
        ]
      },
      {
        type: 'quiz',
        question: 'Bir listeyi ezberledin ve hiç tekrar etmedin. Bir gün sonra yaklaşık ne kadarı aklında kalır?',
        options: [
          { id: 'a', text: 'Yaklaşık %80' },
          { id: 'b', text: 'Yaklaşık %60' },
          { id: 'c', text: 'Yaklaşık %35' }
        ],
        answer: 'c',
        explanation: 'Ebbinghaus’un ölçümünde bir gün sonra yalnızca üçte biri kalmıştı.',
        think: 6,
        reveal: 'Doğru cevap, yaklaşık yüzde otuz beş. Yanıldıysan üzülme: önce tahmin edip sonra doğrusunu görmek, bilginin daha iyi yerleşmesini sağlar.',
        beats: [{ say: 'Anlatmadan önce sen tahmin et. Bir listeyi ezberledin ve hiç tekrar etmedin. Bir gün sonra ne kadarı aklında kalır?', show: ['a', 'b', 'c'] }]
      },
      {
        type: 'chart',
        title: 'Ebbinghaus’un kendi üzerinde ölçtüğü unutma',
        kind: 'line',
        unit: '%',
        data: [
          { id: 'd0', label: 'Hemen', value: 100 },
          { id: 'd1', label: '20 dk', value: 58 },
          { id: 'd2', label: '1 saat', value: 44 },
          { id: 'd3', label: '9 saat', value: 36 },
          { id: 'd4', label: '1 gün', value: 34 },
          { id: 'd5', label: '6 gün', value: 25 },
          { id: 'd6', label: '31 gün', value: 21 }
        ],
        beats: [
          { say: 'Bin sekiz yüz seksenlerde Hermann Ebbinghaus, anlamsız heceler ezberleyip unutmasını kendi üzerinde ölçtü.', show: ['d0'] },
          { say: 'İlk yirmi dakikada neredeyse yarısı gitti. Bir saatin sonunda yarıdan azı kalmıştı.', show: ['d1', 'd2'], focus: ['d1', 'd2'] },
          { say: 'Sonra düşüş yavaşlıyor. Bir günden bir aya kadar geçen sürede kaybolan, ilk saatte kaybolandan çok daha az.', show: ['d3', 'd4', 'd5', 'd6'], focus: ['d4', 'd6'] }
        ]
      }
    ]
  },
  {
    title: 'Hatırlamak öğretir',
    goal: 'Yeniden okumak ile hatırlamaya çalışmak arasındaki farkı anlamak',
    scenes: [
      {
        type: 'misconception',
        title: 'Tekrar okumak yeterli mi?',
        wrong: 'Notları birkaç kez okursam öğrenirim.',
        right: 'Kitabı kapatıp hatırlamaya çalışınca öğrenirsin.',
        why: 'Tanıdık gelmek, hatırlayabilmek değildir.',
        beats: [
          { say: 'En yaygın çalışma yöntemi, notları tekrar tekrar okumaktır.', show: ['wrong'] },
          { say: 'Oysa asıl işe yarayan, kitabı kapatıp hatırlamaya çalışmaktır.', show: ['right'], focus: ['right'] },
          { say: 'Çünkü okudukça metin tanıdık gelir ve bu tanıdıklığı bilmek sanırız. Tanımak kolaydır, hatırlamak ise emek ister. Öğreten de o emektir.', show: ['why'], focus: ['why'] }
        ]
      },
      {
        type: 'compare',
        title: 'Aynı metin, iki çalışma yöntemi',
        left: { heading: 'İki kez oku', items: [{ id: 'l1', text: '**%81**', detail: '5 dakika sonra' }, { id: 'l2', text: '**%42**', detail: '1 hafta sonra' }] },
        right: { heading: 'Bir kez oku, bir kez hatırla', items: [{ id: 'r1', text: '**%75**', detail: '5 dakika sonra' }, { id: 'r2', text: '**%56**', detail: '1 hafta sonra' }] },
        beats: [
          { say: 'Roediger ve Karpicke bunu iki bin altıda sınadı. Bir grup metni iki kez okudu, diğeri bir kez okuyup sonra hatırladıklarını yazdı.', show: ['left', 'right'] },
          { say: 'Beş dakika sonra okuyanlar öndeydi: yüzde seksen bire karşı yetmiş beş.', show: ['l1', 'r1'], focus: ['l1', 'r1'] },
          { say: 'Ama bir hafta sonra tablo tersine döndü. Hatırlamaya çalışanlar yüzde elli altıda, okuyanlar yüzde kırk ikide kaldı.', show: ['l2', 'r2'], focus: ['l2', 'r2'] }
        ]
      },
      {
        type: 'diagram',
        title: 'Her hatırlama aynı yolu biraz daha açar',
        svg: `<svg viewBox="0 0 1000 480">
          <g id="soru"><circle cx="110" cy="240" r="74" fill="none" stroke="var(--c1)" stroke-width="5"/><text x="110" y="250" text-anchor="middle">Soru</text></g>
          <g id="bilgi"><circle cx="890" cy="240" r="74" fill="none" stroke="var(--c2)" stroke-width="5"/><text x="890" y="250" text-anchor="middle">Bilgi</text></g>
          <path id="yol1" d="M190 210 C360 70 640 70 810 210" fill="none" stroke="var(--muted)" stroke-width="4" stroke-dasharray="4 14" stroke-linecap="round"/>
          <path id="yol2" d="M190 240 L810 240" fill="none" stroke="var(--c3)" stroke-width="9" stroke-linecap="round"/>
          <path id="yol3" d="M190 270 C360 410 640 410 810 270" fill="none" stroke="var(--c3)" stroke-width="22" stroke-linecap="round"/>
          <text id="n1" x="500" y="76" text-anchor="middle" fill="var(--muted)">ilk kez: silik bir iz</text>
          <text id="n2" x="500" y="214" text-anchor="middle">birkaç hatırlamadan sonra</text>
          <text id="n3" x="500" y="440" text-anchor="middle">aralıklı tekrarla: geniş bir yol</text>
        </svg>`,
        beats: [
          { say: 'Bunu, bir çayırda iki nokta arasında yürümeye benzetebilirsin. Bir uçta soru, öbür uçta bilgi var.', show: ['soru', 'bilgi'] },
          { say: 'İlk geçişinde geriye yalnızca silik bir iz kalır.', show: ['yol1', 'n1'], focus: ['yol1', 'n1'] },
          { say: 'Oraya her dönüşünde yol belirginleşir.', show: ['yol2', 'n2'], focus: ['yol2', 'n2'] },
          { say: 'Günlere yayılan tekrarlarla geniş bir yola dönüşür. Cevabı okumak ise öbür uca helikopterle inmek gibidir: bilgiye varırsın ama yol açılmaz.', show: ['yol3', 'n3'], focus: ['yol3', 'n3'] }
        ]
      }
    ]
  },
  {
    title: 'Aralıklı tekrar',
    goal: 'Bir tekrar planı kurabilmek',
    scenes: [
      {
        type: 'plot',
        title: 'Her tekrar eğriyi yatırır',
        x: { min: 0, max: 30, label: 'gün' },
        y: { min: 0, max: 100, label: 'hatırlanan (%)' },
        curves: [
          { id: 'hic', expr: '20 + 80*exp(-x/1.6)', label: 'tekrar yok', color: 'c4' },
          { id: 'bir', expr: '30 + 70*exp(-x/7)', label: '1 tekrar', color: 'c3' },
          { id: 'uc', expr: '45 + 55*exp(-x/30)', label: '3 tekrar', color: 'c2' }
        ],
        points: [],
        guides: [],
        beats: [
          { say: 'Şimdi aynı eğriye tekrarların etkisini ekleyelim. Bu bir ölçüm değil, fikri gösteren bir çizim.', show: ['hic'] },
          { say: 'Unutmaya başladığın sırada bir kez hatırlarsan düşüş yavaşlar.', show: ['bir'], focus: ['bir'] },
          { say: 'Birkaç aralıklı tekrardan sonra eğri neredeyse yatay hâle gelir. Bu yüzden aralıklar gittikçe uzayabilir.', show: ['uc'], focus: ['uc'] }
        ]
      },
      {
        type: 'timeline',
        title: 'Basit bir plan',
        events: [
          { id: 'e1', when: 'Bugün', text: 'Dersi izle, sorularda durup düşün' },
          { id: 'e2', when: '1 gün sonra', text: 'Kartları çöz' },
          { id: 'e3', when: '3 gün sonra', text: 'Zorlandıklarını yinele' },
          { id: 'e4', when: '1 hafta sonra', text: 'Kapalı kitapla özetle' },
          { id: 'e5', when: '1 ay sonra', text: 'Kısa bir son yoklama' }
        ],
        beats: [
          { say: 'Pratikte şöyle uygulayabilirsin. Bugün dersi izle ve sorularda gerçekten durup düşün.', show: ['e1'] },
          { say: 'Ertesi gün kartları çöz, üç gün sonra zorlandıklarını yinele.', show: ['e2', 'e3'] },
          { say: 'Bir hafta ve bir ay sonra birer kısa yoklama daha yap. Tarihleri aklında tutman gerekmez, uygulamadaki kartlar zamanı gelince karşına çıkar.', show: ['e4', 'e5'] }
        ]
      },
      {
        type: 'quiz',
        question: 'Yarın sınavın yok ama konuyu bir ay sonra da bilmek istiyorsun. Toplam bir saatini nasıl kullanırsın?',
        options: [
          { id: 'a', text: 'Bugün bir saat aralıksız okurum' },
          { id: 'b', text: 'Aralıklı günlerde, dört kez on beş dakika hatırlamaya çalışırım' },
          { id: 'c', text: 'Bir ay sonra bir saat çalışırım' }
        ],
        answer: 'b',
        explanation: 'Süre aynı, ama hem aralık hem hatırlama çabası var.',
        think: 7,
        reveal: 'Doğru cevap ikincisi. Toplam süre aynı kalıyor. Farkı yaratan, tekrarları günlere yayman ve her seferinde hatırlamaya çalışman.',
        beats: [{ say: 'Son bir soru. Konuyu bir ay sonra da bilmek istiyorsun. Elindeki bir saati nasıl kullanırsın?', show: ['a', 'b', 'c'] }]
      },
      {
        type: 'recap',
        title: 'Aklında kalsın',
        center: 'Kalıcı öğrenme',
        nodes: [
          { id: 'k1', text: 'Unutma en hızlı başta olur', detail: 'ilk gün kritik' },
          { id: 'k2', text: 'Hatırlamak okumaktan güçlüdür', detail: 'kitabı kapat' },
          { id: 'k3', text: 'Tekrarı günlere yay', detail: 'aralıklar uzasın' }
        ],
        beats: [
          { say: 'Toparlayalım, ama önce kendin söyle: bu dersin üç ana fikri neydi?', pause: 3 },
          { say: 'Unutma en hızlı başta olur. Hatırlamaya çalışmak, yeniden okumaktan daha çok öğretir. Ve tekrarı günlere yaymak, aynı sürede daha kalıcı sonuç verir.', show: ['k1', 'k2', 'k3'] },
          { say: 'Şimdi kartlara geç ve ilk hatırlamanı hemen yap.' }
        ]
      }
    ]
  }
]

const study: Study = {
  notes: `Öğrendiğimiz şeylerin çoğunu ilk saatlerde kaybederiz. Bu kaybı durduran, yeniden okumak değil, araya zaman koyarak **hatırlamaya çalışmaktır**.

## Unutma eğrisi

Hermann Ebbinghaus 1885’te anlamsız heceler ezberleyip kendi unutmasını ölçtü.

| Geçen süre | Korunan |
|---|---|
| 20 dakika | %58 |
| 1 saat | %44 |
| 1 gün | %34 |
| 6 gün | %25 |
| 31 gün | %21 |

Düşüş başta çok dik, sonra yavaş. Anlamlı ve ilgi duyulan bilgiler daha yavaş unutulur, ama eğrinin biçimi benzerdir.

## Hatırlamak öğretir

Roediger ve Karpicke’nin 2006’daki deneyinde bir grup metni iki kez okudu, diğeri bir kez okuyup hatırladıklarını yazdı.

| | 5 dakika sonra | 1 hafta sonra |
|---|---|---|
| İki kez okuyan | %81 | %42 |
| Okuyup hatırlayan | %75 | %56 |

Yeniden okumak kısa vadede iyi hissettirir, çünkü metin tanıdık gelir. **Tanımak ile hatırlamak aynı şey değildir.**

## Aralıklı tekrar

Tekrarları günlere yaymak, aynı toplam sürede daha kalıcı sonuç verir. Örnek plan: bugün, 1 gün, 3 gün, 1 hafta ve 1 ay sonra.
`,
  flashcards: [
    { front: 'Unutma en hızlı ne zaman olur?', back: 'Öğrenmenin hemen ardından, ilk saatlerde.' },
    { front: 'Ebbinghaus’un ölçümünde bir gün sonra yaklaşık ne kadarı korunuyordu?', back: 'Yaklaşık üçte biri (%34).' },
    { front: 'Hatırlamaya çalışmak neden yeniden okumaktan daha çok öğretir?', back: 'Bilgiyi bellekten geri çağırma çabası, ona giden yolu güçlendirir. Okurken bu çaba yoktur.' },
    { front: 'Metnin tanıdık gelmesi neden yanıltıcıdır?', back: 'Tanımak kolaydır, ama ipucu olmadan hatırlayabildiğini göstermez.' },
    { front: 'Roediger ve Karpicke deneyinde bir hafta sonra hangi grup öndeydi?', back: 'Bir kez okuyup hatırlayan grup: %56’ya karşı %42.' },
    { front: 'Tekrar aralıkları neden zamanla uzayabilir?', back: 'Her başarılı hatırlama unutmayı yavaşlatır, eğri yataylaşır.' }
  ],
  questions: [
    {
      question: 'Deneyde, çalışmadan beş dakika sonra yapılan testte hangi yöntem öndeydi?',
      options: ['İki kez okumak', 'Bir kez okuyup hatırlamak', 'İkisi aynıydı'],
      answer: 0,
      explanation: 'Kısa vadede yeniden okumak öndeydi (%81’e karşı %75). Üstünlük bir hafta sonra tersine döndü.'
    },
    {
      question: 'Aşağıdakilerden hangisi hatırlama çalışmasıdır?',
      options: ['Notların altını çizmek', 'Videoyu ikinci kez izlemek', 'Boş kâğıda konuyu yazıp sonra kontrol etmek'],
      answer: 2,
      explanation: 'Yalnızca sonuncusunda bilgiyi bellekten geri çağırıyorsun.'
    },
    {
      question: 'Ebbinghaus eğrisine göre hangi aralıkta daha çok bilgi kaybolur?',
      options: ['İlk bir saat', '1. gün ile 31. gün arası'],
      answer: 0,
      explanation: 'İlk saatte %56 kaybolurken 1. gün ile 31. gün arasında yalnızca 13 puan kaybolur.'
    }
  ]
}

const complete = (draft: Draft, id: string): Scene => ({ ...draft, id, beats: draft.beats.map((b) => ({ say: '', show: [], focus: [], pause: 0, ...b })) }) as Scene

export const sampleScenes = (): Scene[][] => chapters.map((c, i) => c.scenes.map((s, k) => complete(s, `c${i + 1}-s${k + 1}`)))
export const sampleStudy = study

export async function createSample(count = chapters.length): Promise<string> {
  const id = randomUUID().slice(0, 8)
  const at = paths(id)
  await mkdir(at.chapters, { recursive: true })
  const plan: Plan = {
    title: 'Öğrendiğini neden unutursun?',
    subject: 'Öğrenme bilimi',
    summary: 'Unutma eğrisi, hatırlama etkisi ve aralıklı tekrar.',
    objectives: ['Unutmanın hızını tahmin etmek', 'Hatırlama ile okumayı ayırt etmek', 'Bir tekrar planı kurmak'],
    keyTerms: [],
    misconceptions: [],
    corrections: [],
    chapters: chapters.slice(0, count).map((c, i) => ({ id: `c${i + 1}`, title: c.title, goal: c.goal, minutes: 1.2, ranges: [], mustCover: [], visuals: [], frames: [] }))
  }
  await writeJson(at.plan, plan)
  await writeJson(at.study, study)
  await writeJson(at.transcript, [{ start: 0, end: 1, text: plan.summary }])
  await Promise.all(sampleScenes().slice(0, count).map((scenes, i) => writeJson(join(at.chapters, `c${i + 1}.json`), scenes)))
  const { voice, speed, theme, height } = getSettings().options
  const project: Project = {
    id,
    createdAt: Date.now(),
    status: 'queued',
    error: null,
    source: { kind: 'file', location: '', title: 'Örnek ders', channel: 'RemakeVideo', duration: 240, thumbnail: null, captions: true },
    options: { ...DEFAULT_OPTIONS, voice, speed, theme, height, sourceFrames: false },
    title: plan.title,
    duration: null,
    usage: { input: 0, output: 0, usd: 0 },
    billed: false,
    steps: STEPS.map((s) => ({ id: s.id, state: 'waiting', fraction: 0, detail: '' }))
  }
  await enqueueReady(project)
  return id
}
