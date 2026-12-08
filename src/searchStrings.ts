import { bi, type Bi } from './i18n';
import type { Kind } from './lib/search-core';

/** Interface text for search, in both languages. */
export const S = {
  search: bi('Buscar', 'Search'),
  searchHint: bi('Busca en todo: lecciones, preguntas, señales, palabras y lo que se dice en los vídeos.', 'Search everything: lessons, questions, signs, words and what is said in the videos.'),
  placeholder: bi('Escribe en español o en inglés…', 'Type in Spanish or English…'),
  label: bi('Buscar en Glorieta', 'Search Glorieta'),
  tip: bi('Da igual escribir con o sin tildes. Pulsa / en cualquier pantalla para buscar.', 'Accents are optional. Press / on any screen to search.'),
  none: bi('No hay resultados. Prueba con otra palabra o en el otro idioma.', 'No results. Try another word, or the other language.'),
  all: bi('Todo', 'All'),
  more: bi('Ver más', 'Show more'),
  answer: bi('Ver la respuesta', 'Show the answer'),
  rightAnswer: bi('Respuesta correcta', 'Right answer'),
  toLesson: bi('Ir a la lección', 'Go to the lesson'),
  playFrom: bi('Ver desde aquí', 'Watch from here'),
  results: (n: number): Bi => bi(n === 1 ? '1 resultado' : `${n} resultados`, n === 1 ? '1 result' : `${n} results`),
  watchBack: bi('← Volver a la búsqueda', '← Back to search'),
  watchMissing: bi('Este vídeo ya no está disponible.', 'This video is no longer available.'),
  watchFrom: (clock: string): Bi => bi(`Empieza en ${clock}, donde se dice la frase que buscaste.`, `Starts at ${clock}, where the line you searched for is said.`),
};

export const kindLabel: Record<Kind, Bi> = {
  lesson: bi('Lecciones', 'Lessons'),
  question: bi('Preguntas', 'Questions'),
  sign: bi('Señales', 'Signs'),
  word: bi('Palabras', 'Words'),
  video: bi('Vídeos', 'Videos'),
  phrase: bi('Frases del examinador', 'Examiner phrases'),
  term: bi('Inglés británico', 'British English'),
  fact: bi('El examen', 'The exam'),
};

/** The label on one result. */
export const kindOne: Record<Kind, Bi> = {
  lesson: bi('Lección', 'Lesson'),
  question: bi('Pregunta', 'Question'),
  sign: bi('Señal', 'Sign'),
  word: bi('Palabra', 'Word'),
  video: bi('Vídeo', 'Video'),
  phrase: bi('Frase del examinador', 'Examiner phrase'),
  term: bi('Inglés británico', 'British English'),
  fact: bi('El examen', 'The exam'),
};

/** The order the filter chips appear in. */
export const kindOrder: Kind[] = ['lesson', 'question', 'sign', 'word', 'video', 'phrase', 'term', 'fact'];
