"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AREA_COLOURS, STAFF_AREAS, type EyeMark, type StaffAreaKey, type StaffShape } from "@/src/lib/staffReview/model";
import { bounds, marksOn, zoomFor, type ZoomMarks } from "@/src/lib/report/markZoom";

type Photo = { url: string; rawUrl?: string; label: string; pose: string };

const EASE = "duration-700 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none";

/** The detector draws its crescents in red; keep them looking the same here. */
const EYE_COLOUR = "#ff0000";

/**
 * Every photo stays mounted and fades in or out. Marks are drawn over the clean photo, so choosing
 * a concern shows only its marks, zooms to them and dims the rest. (Reviews sent before marks were
 * kept separately still use their painted photo while no concern is chosen.)
 */
export function ZoomStage({
  photos,
  activeIndex,
  area,
  marks,
  onReady,
}: {
  photos: Photo[];
  activeIndex: number;
  area: StaffAreaKey | null;
  marks: ZoomMarks;
  onReady: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const label = STAFF_AREAS.find((a) => a.key === area)?.label;
  const active = photos[activeIndex];
  const noMarks = area && active && marksOn(marks, active.pose, area).count === 0;

  return (
    <div ref={ref} className="absolute inset-0">
      {photos.map((photo, i) => (
        <Layer
          key={`${photo.pose}:${photo.url}`}
          photo={photo}
          shown={i === activeIndex}
          area={area}
          marks={marks}
          stage={stage}
          onReady={i === activeIndex ? onReady : undefined}
        />
      ))}
      {noMarks ? (
        <p className="pointer-events-none absolute inset-x-0 bottom-8 z-[3] mx-auto w-fit rounded-full bg-black/60 px-3 py-1 text-[12px] font-semibold text-white">
          No {label?.toLowerCase()} marks on this photo
        </p>
      ) : null}
    </div>
  );
}

function Layer({
  photo,
  shown,
  area,
  marks,
  stage,
  onReady,
}: {
  photo: Photo;
  shown: boolean;
  area: StaffAreaKey | null;
  marks: ZoomMarks;
  stage: { w: number; h: number };
  onReady?: () => void;
}) {
  const [aspect, setAspect] = useState<number | null>(null);
  const img = useRef<HTMLImageElement>(null);
  const loaded = (el: HTMLImageElement) => {
    if (el.naturalWidth > 0) setAspect(el.naturalWidth / el.naturalHeight);
  };
  // A cached photo can finish loading before React attaches onLoad.
  useEffect(() => {
    if (img.current?.complete) loaded(img.current);
  }, []);
  useEffect(() => {
    if (shown && aspect) onReady?.();
  }, [shown, aspect, onReady]);

  const ar = aspect ?? 3 / 4;
  const wide = stage.h > 0 && ar > stage.w / stage.h;
  const box = wide ? { w: stage.w, h: stage.w / ar } : { w: stage.h * ar, h: stage.h };

  const here = area ? marksOn(marks, photo.pose, area) : { shapes: [], eyes: [] as EyeMark[], count: 0 };
  const zoom = zoomFor(bounds(here.shapes, here.eyes, box.w, box.h), box, stage);
  const imgClass = "absolute inset-0 h-full w-full object-contain";

  return (
    <div
      className={`absolute left-1/2 top-1/2 transition-opacity ${EASE} ${shown ? "opacity-100" : "opacity-0"}`}
      style={{ width: box.w, height: box.h, marginLeft: -box.w / 2, marginTop: -box.h / 2 }}
      aria-hidden={!shown}
    >
      <div
        className={`absolute inset-0 transition-transform ${EASE}`}
        style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={img}
          src={marks.layered && photo.rawUrl ? photo.rawUrl : photo.url}
          alt={photo.label}
          draggable={false}
          onLoad={(e) => loaded(e.currentTarget)}
          className={imgClass}
        />
        {photo.rawUrl && !marks.layered ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo.rawUrl}
            alt=""
            draggable={false}
            className={`${imgClass} transition-opacity ${EASE} ${area ? "opacity-100" : "opacity-0"}`}
          />
        ) : null}
        {box.w > 0
          ? STAFF_AREAS.map((a) => {
              const mine = marksOn(marks, photo.pose, a.key);
              if (mine.count === 0) return null;
              return (
                <Spotlight
                  key={a.key}
                  shapes={mine.shapes}
                  eyes={mine.eyes}
                  colour={AREA_COLOURS[a.key]}
                  box={box}
                  scale={zoomFor(bounds(mine.shapes, mine.eyes, box.w, box.h), box, stage).scale}
                  on={area ? area === a.key : marks.layered}
                  dim={area != null}
                />
              );
            })
          : null}
      </div>
    </div>
  );
}

/** One area's marks; when it is the chosen concern, the rest of the photo is dimmed around them. */
function Spotlight({
  shapes,
  eyes,
  colour,
  box,
  scale,
  on,
  dim,
}: {
  shapes: StaffShape[];
  eyes: EyeMark[];
  colour: string;
  box: { w: number; h: number };
  scale: number;
  on: boolean;
  dim: boolean;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { w, h } = box;
  const pad = w * 0.035;
  const path = (points: Array<{ x: number; y: number }>) => points.map((p) => `${p.x * w},${p.y * h}`).join(" ");
  const eyePath = (line: Array<[number, number]>) => path(line.map(([x, y]) => ({ x, y })));
  const points = (s: StaffShape) =>
    s.type === "line" ? [{ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }] : s.type === "curve" ? s.points : [];

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={`pointer-events-none absolute inset-0 h-full w-full overflow-visible transition-opacity ${EASE} ${
        on ? "opacity-100" : "opacity-0"
      }`}
    >
      <defs>
        <filter id={`soft${id}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={pad * 0.45} />
        </filter>
        <mask id={`dim${id}`} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={h}>
          <rect width={w} height={h} fill="white" />
          <g filter={`url(#soft${id})`} fill="black" stroke="black" strokeLinecap="round" strokeLinejoin="round">
            {shapes.map((s, i) =>
              s.type === "circle" ? (
                <circle key={i} cx={s.cx * w} cy={s.cy * h} r={s.r * w + pad} stroke="none" />
              ) : (
                <polyline key={i} points={path(points(s))} fill="none" strokeWidth={pad * 2} />
              )
            )}
            {eyes.map((eye, i) => (
              // The area between the lid line and the lower arc, with a little room around it.
              <polygon
                key={`e${i}`}
                points={[eyePath(eye[0]!), eyePath([...(eye[1] ?? [])].reverse())].join(" ")}
                strokeWidth={pad * 2}
              />
            ))}
          </g>
        </mask>
      </defs>
      <rect
        width={w}
        height={h}
        fill="#0b0914"
        fillOpacity={0.55}
        mask={`url(#dim${id})`}
        className={`transition-opacity ${EASE} ${dim ? "opacity-100" : "opacity-0"}`}
      />
      {/* Line weight is divided by the zoom so marks stay fine when enlarged. */}
      <g stroke={colour} strokeWidth={2 / scale} strokeLinecap="round" strokeLinejoin="round" fill="none">
        {shapes.map((s, i) =>
          s.type === "circle" ? (
            <circle key={i} cx={s.cx * w} cy={s.cy * h} r={s.r * w} fill={colour} fillOpacity={0.12} />
          ) : (
            <polyline key={i} points={path(points(s))} />
          )
        )}
        {eyes.flatMap((eye, i) =>
          eye.map((line, j) => (
            <polyline
              key={`e${i}-${j}`}
              points={eyePath(line)}
              stroke={EYE_COLOUR}
              strokeDasharray={`${5 / scale} ${4 / scale}`}
            />
          ))
        )}
      </g>
    </svg>
  );
}
