/** The few fixed words the video itself shows, per narration language. */
export interface Labels {
  example: string
  nonexample: string
  problem: string
  answer: string
  think: string
  wrong: string
  right: string
  limit: string
}
const L = (example: string, nonexample: string, problem: string, answer: string, think: string, wrong: string, right: string, limit: string): Labels => ({
  example, nonexample, problem, answer, think, wrong, right, limit
})
const LABELS: Record<string, Labels> = {
  tr: L('Örnek', 'Örnek değil', 'Soru', 'Cevap', 'Düşün', 'Yaygın yanılgı', 'Doğrusu', 'Benzetmenin sınırı'),
  en: L('Example', 'Not an example', 'Problem', 'Answer', 'Think', 'Common mistake', 'In fact', 'Where the analogy stops'),
  de: L('Beispiel', 'Kein Beispiel', 'Aufgabe', 'Antwort', 'Überlege', 'Häufiger Irrtum', 'Richtig ist', 'Grenze des Vergleichs'),
  fr: L('Exemple', 'Contre-exemple', 'Problème', 'Réponse', 'Réfléchis', 'Erreur fréquente', 'En réalité', 'Limite de l’analogie'),
  es: L('Ejemplo', 'No es ejemplo', 'Problema', 'Respuesta', 'Piensa', 'Error común', 'En realidad', 'Límite de la analogía'),
  it: L('Esempio', 'Non è un esempio', 'Problema', 'Risposta', 'Rifletti', 'Errore comune', 'In realtà', 'Limite dell’analogia'),
  pt: L('Exemplo', 'Não é exemplo', 'Problema', 'Resposta', 'Pense', 'Erro comum', 'Na verdade', 'Limite da analogia'),
  nl: L('Voorbeeld', 'Geen voorbeeld', 'Opgave', 'Antwoord', 'Denk na', 'Veelgemaakte fout', 'In werkelijkheid', 'Grens van de vergelijking'),
  pl: L('Przykład', 'To nie przykład', 'Zadanie', 'Odpowiedź', 'Pomyśl', 'Częsty błąd', 'W rzeczywistości', 'Granica analogii'),
  ru: L('Пример', 'Не пример', 'Задача', 'Ответ', 'Подумай', 'Частая ошибка', 'На самом деле', 'Где аналогия не работает'),
  uk: L('Приклад', 'Не приклад', 'Задача', 'Відповідь', 'Подумай', 'Поширена помилка', 'Насправді', 'Де аналогія не працює'),
  ar: L('مثال', 'ليس مثالاً', 'مسألة', 'الجواب', 'فكّر', 'خطأ شائع', 'الصحيح', 'حدود التشبيه')
}
export const labelsOf = (language: string): Labels => LABELS[language] ?? LABELS.en
