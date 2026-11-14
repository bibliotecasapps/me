// Aulas do Isaac gravadas. O vídeo fica no Google Drive (arquivo compartilhado "qualquer pessoa com o link").
// Draft lessons are shown only to owners; students see published recordings.
const I = 'Isaac · Dev e especialista em IA';
const drive = id => `https://drive.google.com/file/d/${id}/view`;
export const ISAAC_LESSONS = [
  { id: 'isaac-01', number: '01', title: 'Aula 01 · 27 de outubro', instructor: I, src: drive('11XqeAqLCH1YbXBFFiTsdLkUXwNMAed8J'), poster: '', duration: '56:30' },
  { id: 'isaac-02', number: '02', title: 'Aula 02 · 28 de outubro', instructor: I, src: drive('1V8qK2L9Xs-SIaqyMEWL8LXlr43Px2c_m'), poster: '', duration: '1:44:51' },
  { id: 'isaac-03', number: '03', title: 'Aula 03 · 29 de outubro', instructor: I, src: drive('18-7GOuDUucxxqkl9gc1F0PL5VkAwkwQc'), poster: '', duration: '' },
  { id: 'isaac-04', number: '04', title: 'Aula 04 · 31 de outubro', instructor: I, src: drive('1zJsIoopXnir0zh6tLCm0heGwt1i095mf'), poster: '', duration: '' }
];
