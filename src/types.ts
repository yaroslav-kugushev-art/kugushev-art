export type HallId = 'atrium' | 'dark' | 'blue';

export type ArtworkKind = 'painting' | 'digital' | 'graphic' | 'object';

export interface Artwork {
  /** Стабильный латинский идентификатор, используется в 3D-сцене и UI. */
  id: string;
  title: string;
  year: number | null;
  /** 'artist' — название из публикации автора, 'curator' — название для виртуальной экспозиции. */
  titleSource: 'artist' | 'curator';
  kind: ArtworkKind;
  /** Например: «Холст, акрил», «Цифровая работа, Sora». */
  medium: string;
  hall: HallId;
  /** 1–2 предложения о работе, без выдуманных фактов. */
  description: string;
  /** Полноразмерное изображение, например /artworks/magma.jpg */
  image: string;
  /** Небольшая версия для списка работ и миниатюр. */
  thumb: string;
  /** Описание изображения для доступности. */
  alt: string;
  /** Ссылка на публикацию в VK, откуда взята работа. */
  sourceUrl: string;
  /** Номер поста VK (wall4429697_<id>). */
  vkPostId: number | null;
  /** Преобладающий цвет работы — для фона карточки в UI. */
  accent: string;
}

export interface ArtworkDataFile {
  artist: {
    name: string;
    vkUrl: string;
    city: string;
  };
  artworks: Artwork[];
}
