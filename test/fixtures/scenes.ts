import type { Scene } from '@shared/lesson'

const beat = (say: string, show: string[] = [], focus: string[] = []) => ({ say, show, focus, pause: 0 })
const talk = 'Burada anlatıcı ekranda beliren parçayı açıklar.'

/** One scene of every type, filled about as full as the prompts allow. */
export const everyScene: Scene[] = [
  { id: 'title', type: 'title', kicker: 'Mekanik', title: 'Newton’un ikinci yasası neyi söyler, neyi söylemez?', subtitle: 'Kuvvet hareketi değil, hareketin değişimini açıklar', beats: [beat(talk, ['title', 'subtitle'])] },
  {
    id: 'points', type: 'points', style: 'steps', title: 'Bir kuvvet sorusunu çözme sırası',
    items: [
      { id: 'a', text: 'Cismi **tek başına** çiz', detail: 'Üzerine etkiyen her kuvveti okla göster, uyguladıklarını değil.' },
      { id: 'b', text: 'Bir yön seç ve pozitif say' },
      { id: 'c', text: 'Kuvvetleri topla: $\\sum F = F_1 - F_2$', detail: 'Zıt yönlüler eksi işaretle girer.' },
      { id: 'd', text: '$\\sum F = ma$ eşitliğini yaz' },
      { id: 'e', text: 'Birimi ve işareti kontrol et' }
    ],
    beats: [beat(talk, ['a', 'b', 'c']), beat(talk, ['d', 'e'], ['d'])]
  },
  { id: 'definition', type: 'definition', term: 'Eylemsizlik', definition: 'Bir cismin, üzerine net kuvvet etkimedikçe **hızını koruma** eğilimidir.', example: 'Otobüs fren yapınca öne doğru gidersin, çünkü gövden eski hızını sürdürür.', nonexample: 'Topun havada düşmesi. Burada yer çekimi net bir kuvvettir.', beats: [beat(talk, ['term', 'definition']), beat(talk, ['example']), beat(talk, ['nonexample'], ['nonexample'])] },
  {
    id: 'math', type: 'math', title: 'İkinci dereceden denklemin kökleri',
    lines: [
      { id: 'l1', tex: 'ax^2 + bx + c = 0', note: '$a \\neq 0$' },
      { id: 'l2', tex: 'x^2 + \\frac{b}{a}x = -\\frac{c}{a}', note: 'her tarafı $a$’ya böl' },
      { id: 'l3', tex: '\\left(x + \\frac{b}{2a}\\right)^2 = \\frac{b^2 - 4ac}{4a^2}', note: 'kareye tamamla' },
      { id: 'l4', tex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', note: 'karekök al' }
    ],
    beats: [beat(talk, ['l1', 'l2']), beat(talk, ['l3']), beat(talk, ['l4'], ['l4'])]
  },
  {
    id: 'worked', type: 'worked', title: 'Çözümlü örnek', problem: '4 kg’lık bir kutuya sağa 20 N, sola 8 N kuvvet uygulanıyor. İvmesi kaç $m/s^2$ olur?',
    steps: [
      { id: 's1', text: 'Sağı pozitif seç ve net kuvveti bul', tex: '\\sum F = 20 - 8 = 12\\ \\text{N}' },
      { id: 's2', text: 'İkinci yasayı yaz', tex: '12 = 4 \\cdot a' },
      { id: 's3', text: 'İvmeyi yalnız bırak', tex: 'a = \\frac{12}{4} = 3\\ \\text{m/s}^2' }
    ],
    answer: '$a = 3\\ \\text{m/s}^2$, sağa doğru', beats: [beat(talk, ['problem']), beat(talk, ['s1']), beat(talk, ['s2', 's3']), beat(talk, ['answer'], ['answer'])]
  },
  {
    id: 'diagram', type: 'diagram', title: 'Kutuya etkiyen kuvvetler',
    svg: '<svg viewBox="0 0 1000 560"><defs><marker id="ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--c2)"/></marker></defs><line id="zemin" x1="120" y1="400" x2="880" y2="400" stroke="var(--muted)" stroke-width="4"/><g id="kutu"><rect x="410" y="250" width="180" height="150" rx="10" fill="var(--surface)" stroke="var(--ink)" stroke-width="4"/><text x="500" y="336" text-anchor="middle">4 kg</text></g><g id="sag"><line x1="590" y1="325" x2="800" y2="325" stroke="var(--c2)" stroke-width="8" marker-end="url(#ok)"/><text x="700" y="296" text-anchor="middle">20 N</text></g><g id="sol"><line x1="410" y1="325" x2="290" y2="325" stroke="var(--c2)" stroke-width="8" marker-end="url(#ok)"/><text x="345" y="296" text-anchor="middle">8 N</text></g></svg>',
    beats: [beat(talk, ['zemin', 'kutu']), beat(talk, ['sag', 'sol'], ['sag'])]
  },
  {
    id: 'compare', type: 'compare', title: 'Kütle ve ağırlık',
    left: { heading: 'Kütle', items: [{ id: 'a1', text: 'Madde miktarı' }, { id: 'a2', text: 'Birimi kilogram' }, { id: 'a3', text: 'Ay’da da aynıdır', detail: 'Yere göre değişmez' }] },
    right: { heading: 'Ağırlık', items: [{ id: 'b1', text: 'Yer çekimi kuvveti' }, { id: 'b2', text: 'Birimi newton' }, { id: 'b3', text: 'Ay’da altıda biri', detail: '$G = mg$ ve $g$ farklı' }] },
    beats: [beat(talk, ['left', 'right', 'a1', 'b1']), beat(talk, ['a2', 'b2', 'a3', 'b3'], ['a3', 'b3'])]
  },
  {
    id: 'analogy', type: 'analogy', title: 'Elektrik devresini suya benzet', familiar: 'Su tesisatı', concept: 'Elektrik devresi',
    pairs: [{ id: 'p1', familiar: 'Pompanın basıncı', concept: 'Pilin gerilimi' }, { id: 'p2', familiar: 'Suyun debisi', concept: 'Akım' }, { id: 'p3', familiar: 'Borunun darlığı', concept: 'Direnç' }],
    limit: 'Kablo kesilince elektrik dışarı akmaz, akım durur.', beats: [beat(talk, ['p1', 'p2', 'p3']), beat(talk, ['limit'], ['limit'])]
  },
  {
    id: 'table', type: 'table', title: 'Hareket türleri', columns: ['Hareket', 'Hız', 'İvme', 'Net kuvvet'],
    rows: [{ id: 'r1', cells: ['Durgun', 'sıfır', 'sıfır', 'sıfır'] }, { id: 'r2', cells: ['Sabit hızlı', 'sabit', 'sıfır', 'sıfır'] }, { id: 'r3', cells: ['Düzgün hızlanan', 'düzenli artar', 'sabit', 'sabit'] }, { id: 'r4', cells: ['Serbest düşme', '$v = gt$', '$g$', '$mg$'] }],
    beats: [beat(talk, ['r1', 'r2']), beat(talk, ['r3', 'r4'], ['r4'])]
  },
  { id: 'flow', type: 'flow', title: 'Fotosentezin akışı', layout: 'row', nodes: [{ id: 'n1', label: 'Işık', detail: 'klorofil soğurur' }, { id: 'n2', label: 'Su parçalanır', detail: 'oksijen çıkar' }, { id: 'n3', label: 'ATP ve NADPH' }, { id: 'n4', label: 'Calvin döngüsü', detail: 'karbondioksit bağlanır' }, { id: 'n5', label: 'Glikoz' }], beats: [beat(talk, ['n1', 'n2', 'n3']), beat(talk, ['n4', 'n5'], ['n4'])] },
  { id: 'cycle', type: 'flow', title: 'Su döngüsü', layout: 'cycle', nodes: [{ id: 'n1', label: 'Buharlaşma' }, { id: 'n2', label: 'Yoğunlaşma' }, { id: 'n3', label: 'Yağış' }, { id: 'n4', label: 'Akış', detail: 'nehir ve yeraltı' }], beats: [beat(talk, ['n1', 'n2']), beat(talk, ['n3', 'n4'], ['n3'])] },
  {
    id: 'plot', type: 'plot', title: 'Parabol ve teğeti', x: { min: -3, max: 3, label: 'x' }, y: { min: -2, max: 8, label: 'y' },
    curves: [{ id: 'f', expr: 'x^2', label: '$y = x^2$', color: 'c1' }, { id: 't', expr: '2*x - 1', label: 'teğet', color: 'c3' }],
    points: [{ id: 'p', x: 1, y: 1, label: '(1, 1)', color: 'c2' }], guides: [{ id: 'g', axis: 'x', at: 1, label: 'x = 1' }], beats: [beat(talk, ['f']), beat(talk, ['p', 'g']), beat(talk, ['t'], ['t'])]
  },
  { id: 'chart', type: 'chart', title: 'Yıllara göre üretim', kind: 'bar', unit: 'ton', data: [{ id: 'd1', label: '2021', value: 120 }, { id: 'd2', label: '2022', value: 180 }, { id: 'd3', label: '2023', value: 95 }, { id: 'd4', label: '2024', value: 240 }], beats: [beat(talk, ['d1', 'd2']), beat(talk, ['d3', 'd4'], ['d3'])] },
  { id: 'code', type: 'code', title: 'İkili arama', language: 'python', code: 'def ara(dizi, hedef):\n    sol, sag = 0, len(dizi) - 1\n    while sol <= sag:\n        orta = (sol + sag) // 2\n        if dizi[orta] == hedef:\n            return orta\n        if dizi[orta] < hedef:\n            sol = orta + 1\n        else:\n            sag = orta - 1\n    return -1', marks: [{ id: 'm1', from: 4, to: 4, note: 'Her adımda ortaya bak' }, { id: 'm2', from: 7, to: 10, note: 'Yanlış yarıyı at' }], beats: [beat(talk), beat(talk, ['m1'], ['m1']), beat(talk, ['m2'], ['m2'])] },
  { id: 'timeline', type: 'timeline', title: 'Atom modelinin gelişimi', events: [{ id: 'e1', when: '1803', text: 'Dalton: bölünemeyen küre' }, { id: 'e2', when: '1897', text: 'Thomson elektronu keşfeder' }, { id: 'e3', when: '1911', text: 'Rutherford: atomun çoğu boşluk, ortada küçük ve yoğun bir çekirdek' }, { id: 'e4', when: '1913', text: 'Bohr: belirli enerji düzeyleri' }], beats: [beat(talk, ['e1', 'e2']), beat(talk, ['e3', 'e4'], ['e3'])] },
  { id: 'frame', type: 'frame', title: 'Hocanın tahtası', frame: 'f001.jpg', caption: 'Orijinal videodan, 4:12', marks: [{ id: 'k', x: 0.2, y: 0.25, w: 0.35, h: 0.3, label: 'bu terim' }], beats: [beat(talk), beat(talk, ['k'], ['k'])] },
  { id: 'misconception', type: 'misconception', title: 'Hareket için kuvvet gerekir mi?', wrong: 'Hareket eden her cismin üzerinde hareket yönünde bir kuvvet vardır.', right: 'Kuvvet, hareketi değil hareketin değişimini sağlar.', why: 'Sürtünmesiz buzda kayan disk, itilmeden aynı hızla gitmeyi sürdürür.', beats: [beat(talk, ['wrong']), beat(talk, ['right']), beat(talk, ['why'], ['why'])] },
  { id: 'recap', type: 'recap', title: 'Aklında kalsın', center: '$\\sum F = ma$', nodes: [{ id: 'n1', text: 'Kuvvet ivme doğurur', detail: 'hız değil' }, { id: 'n2', text: 'Net kuvvet önemlidir' }, { id: 'n3', text: 'Kütle arttıkça ivme azalır', detail: 'aynı kuvvet için' }, { id: 'n4', text: 'Yön işarettir' }, { id: 'n5', text: 'Sabit hızda net kuvvet sıfırdır' }], beats: [beat(talk, ['n1', 'n2', 'n3']), beat(talk, ['n4', 'n5'])] },
  { id: 'quiz', type: 'quiz', question: 'Sabit hızla giden bir arabaya etkiyen net kuvvet nedir? Yatay yolda, düz bir çizgide ilerlediğini düşün.', options: [{ id: 'a', text: 'Hareket yönünde ve sıfırdan büyük' }, { id: 'b', text: 'Sıfır' }, { id: 'c', text: 'Harekete zıt yönde, sürtünme kadar' }, { id: 'd', text: 'Arabanın ağırlığı kadar' }], answer: 'b', explanation: 'Hız değişmiyorsa ivme sıfırdır. $\\sum F = ma$ eşitliğinden net kuvvet de sıfır çıkar; motorun itmesi sürtünmeyi tam dengeler.', think: 6, reveal: talk, beats: [beat(talk, ['a', 'b', 'c', 'd'])] },
  { id: 'open', type: 'quiz', question: 'Asansör yukarı doğru hızlanırken tartı neden daha büyük bir değer gösterir?', answer: 'Tartının seni yukarı itmesi ağırlığını yenip bir de ivmelendirmelidir: $N = mg + ma$.', explanation: 'Tartı ağırlığı değil, sana uyguladığı tepkiyi ölçer.', think: 8, reveal: talk, beats: [beat(talk)] }
]
