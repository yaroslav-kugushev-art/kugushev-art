import { EXHIBITION_TITLE, clamp01 } from './constants';
import { Monogram } from './Monogram';

const CAPTIONS: ReadonlyArray<readonly [number, string]> = [
  [0.18, 'Открываем двери'],
  [0.5, 'Зажигаем свет в залах'],
  [0.82, 'Готовим экспозицию'],
  [0.995, 'Последние штрихи'],
];

function captionFor(progress: number): string {
  for (const [limit, caption] of CAPTIONS) {
    if (progress < limit) return caption;
  }
  return 'Галерея готова';
}

export function LoadingView({ progress }: { progress: number }) {
  const value = clamp01(progress);
  const percent = Math.round(value * 100);

  return (
    <section className="gu-loading" aria-label="Загрузка галереи" aria-busy="true">
      <div className="gu-grain" aria-hidden="true" />
      <div className="gu-vignette" aria-hidden="true" />

      <div className="gu-loading__center">
        <div className="gu-loading__mark">
          <Monogram size="lg" />
        </div>
        <p className="gu-loading__brand">КУГУШЕВ</p>
        <p className="gu-loading__sub">Виртуальная галерея</p>
        <p className="gu-loading__title">{EXHIBITION_TITLE}</p>

        <div className="gu-loading__progress">
          <div
            className="gu-loading__track"
            role="progressbar"
            aria-label="Загрузка галереи"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <span className="gu-loading__fill" style={{ transform: `scaleX(${value})` }} />
          </div>
          <div className="gu-loading__meta">
            <span className="gu-loading__caption">{captionFor(value)}</span>
            <span className="gu-loading__percent">{percent}%</span>
          </div>
        </div>
      </div>

      <footer className="gu-loading__foot" aria-hidden="true">
        <span>Ярослав Кугушев</span>
        <span>Коломна</span>
      </footer>
    </section>
  );
}
