const icons = {
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M6 10h12q2 0 2 2v8H4v-8q0-2 2-2M12 14v2",
  compare: "M12 2v20M9 5H4v14h5m6-14h5v14h-5",
  swap: "M3 8h17l-4-4m5 12H4l4 4",
  frame: "M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M8 12h8m-4-4v8",
  check: "m4 13 5 5L20 6",
  back: "M20 12H4m6-6-6 6 6 6",
};
import { useState } from "react";
import { looks } from "../../../packages/shared/catalog";
export const src = (n: number) => "/img/" + n + ".jpg";
export const ids = [1, 2, 3, 4];
export const demoPairs = [
  "00",
  "11",
  "22",
  "33",
  "44",
  "23",
  "21",
  "31",
  "32",
  "42",
  "13",
  "14",
];
export function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}
export function Portrait({
  image,
  original,
  alt,
  hero,
}: {
  image: string;
  original: string;
  alt: string;
  hero?: number;
}) {
  const [before, toggle] = useState(false);
  return (
    <div className={before ? "portrait before" : "portrait"}>
      <img src={before ? original : image} alt={before ? "原图" : alt} />
      {hero && (
        <>
          <span className="badge">AI 造型示例</span>
          <div className="caption">
            <div>
              <strong>{looks[hero - 1].name}</strong>
              <span>{looks[hero - 1].hair}</span>
            </div>
            <i>
              0{hero} <sub>/ 04</sub>
            </i>
          </div>
        </>
      )}
      <button
        className="compare"
        aria-pressed={before}
        onClick={() => toggle(!before)}
      >
        <Icon name="compare" />
        {before ? "看效果" : "看原图"}
      </button>
    </div>
  );
}
export function Landing({
  upload,
  demo,
}: {
  upload: () => void;
  demo: () => void;
}) {
  const [hero, set] = useState(2);
  return (
    <section className="landing">
      <div className="intro">
        <div className="eyebrow">AI BEAUTY STUDIO</div>
        <h1>
          一张自拍，
          <br />
          找到你的<em>妆发风格</em>
        </h1>
        <p>
          从日常通勤到舞台演出，按你的五官定制造型。
          <br />
          换一款妆，试一种发型，找到喜欢的搭配。
        </p>
        <div className="actions">
          <button className="primary" onClick={upload}>
            <Icon name="upload" />
            上传自拍
          </button>
          <button className="secondary" onClick={demo}>
            体验示例 <Icon name="arrow" />
          </button>
        </div>
        <small>
          <Icon name="lock" />
          照片在本机预览，确认分析或生成后才会发送
        </small>
      </div>
      <div className="gallery">
        <Portrait
          key={hero}
          hero={hero}
          image={src(hero)}
          original={src(0)}
          alt="妆发示例"
        />
        <div className="strip">
          {ids.map((i) => (
            <button
              key={i}
              className={hero === i ? "thumb active" : "thumb"}
              aria-pressed={hero === i}
              onClick={() => set(i)}
            >
              <img src={src(i)} alt={looks[i - 1].name} />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
