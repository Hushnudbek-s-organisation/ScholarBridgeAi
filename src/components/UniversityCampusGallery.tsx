"use client";

import {useText} from "./tools/common";
import { useState } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight, ExternalLink, Maximize2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { campusPhotoSrc, onWikimediaThumbError } from "@/lib/wikimediaThumb";
import { Button } from "@/components/ui/Button";
import { PanelDialog } from "@/components/ui/PanelDialog";

export interface UniversityCampusImage {
  id: number;
  imageUrl: string;
  altText: string | null;
  caption: string | null;
  sourceUrl: string;
}

// Use sizes supplied by Commons. A missing thumbnail must not leave a
// broken image icon over the header on the server-rendered public page.
export function UniversityCampusCover({ url, className }: { url: string; className: string }) {
  const [attempt, setAttempt] = useState(0);
  const sources = [...new Set([campusPhotoSrc(url, 1280), campusPhotoSrc(url, 960), url])];
  if (!sources[attempt]) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={sources[attempt]} alt="" decoding="async" className={className}
    onError={() => setAttempt(step => step + 1)} />;
}

export function UniversityCampusGallery({ images:all, headingId, universityName }: {
  images: UniversityCampusImage[];
  headingId: string;
  universityName: string;
}) {
  const t = useTranslations("university");
  const [selected, setSelected] = useState<number | null>(null);
  const tr=useText(), [category,filter]=useState(0);
  const groups=[all,all.filter(p=>/residen|dormitor|housing|yotoq|общежит/i.test([p.caption,p.altText,p.imageUrl].join(" "))),all.filter(p=>/librar|kutubxona|библиот/i.test([p.caption,p.altText,p.imageUrl].join(" ")))];
  const images=groups[category].length?groups[category]:all;
  if (!images.length) return null;

  const image = selected === null ? null : images[selected];
  const step = (delta: number) => setSelected((index) => (
    index === null ? null : (index + delta + images.length) % images.length
  ));

  return (
    <section aria-labelledby={headingId} className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700">
      <h3 id={headingId} tabIndex={-1} className="scroll-mt-24 text-lg font-extrabold tracking-tight text-ink-heading">
        {t("detailNavigation.photos")}
      </h3>
      {groups.slice(1).some(list=>list.length>0)&&<div className="mt-3 flex flex-wrap gap-2">{[tr("Barchasi","All","Все"),tr("Yotoqxona","Housing","Общежития"),tr("Kutubxona","Libraries","Библиотеки")].map((label,i)=>groups[i].length>0&&<Button size="sm" key={i} variant={i===category?"primary":"outline"} onClick={()=>{filter(i);setSelected(null)}}>{label} · {groups[i].length}</Button>)}</div>}
      <div className={`mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 ${images.length > 4 ? "xl:grid-cols-3" : ""}`}>
        {images.map((photo, index) => (
          <figure key={photo.id} className="min-w-0 overflow-hidden rounded-surface border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
            <Button
              type="button"
              variant="unstyled"
              aria-haspopup="dialog"
              aria-label={t("detailNavigation.openPhoto", { name: photo.altText || photo.caption || universityName })}
              className="group relative block w-full bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-500 dark:bg-slate-800"
              onClick={() => setSelected(index)}
            >
              <Image
                src={campusPhotoSrc(photo.imageUrl, 640)}
                loading="lazy" decoding="async"
                unoptimized
                alt=""
                width={640}
                height={400}
                onError={onWikimediaThumbError(photo.imageUrl)}
                className="aspect-[8/5] w-full object-cover"
              />
              <span className="absolute right-2 bottom-2 rounded-control bg-black/75 p-2 text-white group-hover:bg-indigo-700">
                <Maximize2 size={16} aria-hidden />
              </span>
            </Button>
            <figcaption className="space-y-1 px-3 py-2 text-xs text-ink-body">
              <p className="font-semibold break-words">{photo.caption || photo.altText || universityName}</p>
              <a href={photo.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-700 hover:underline dark:text-indigo-300">
                <ExternalLink size={12} aria-hidden /> {t("sourceLink")}
              </a>
            </figcaption>
          </figure>
        ))}
      </div>
      {image && selected !== null && (
        <PanelDialog title={t("detailNavigation.photos")} onClose={() => setSelected(null)} className="max-w-4xl"
          onKeyDown={(event) => {
            if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
              event.preventDefault();
              step(event.key === "ArrowRight" ? 1 : -1);
            }
          }}>
          <figure aria-live="polite">
            <Image
              key={image.id}
              src={campusPhotoSrc(image.imageUrl, 960)}
              unoptimized
              alt={image.altText || image.caption || universityName}
              width={960}
              height={600}
              onError={onWikimediaThumbError(image.imageUrl)}
              className="h-[min(54dvh,32rem)] w-full rounded-control bg-slate-950 object-contain"
            />
            <figcaption className="mt-3 flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0 break-words">
                <p className="font-bold">{image.caption || image.altText || universityName}</p>
                <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-700 hover:underline dark:text-indigo-300">
                  <ExternalLink size={13} aria-hidden /> {t("sourceLink")}
                </a>
              </div>
              <span className="shrink-0 tabular-nums text-ink-body">{selected + 1} / {images.length}</span>
            </figcaption>
          </figure>
          {images.length > 1 && (
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => step(-1)}><ArrowLeft size={16} aria-hidden />{t("detailNavigation.previousPhoto")}</Button>
              <Button type="button" variant="secondary" onClick={() => step(1)}>{t("detailNavigation.nextPhoto")}<ArrowRight size={16} aria-hidden /></Button>
            </div>
          )}
        </PanelDialog>
      )}
    </section>
  );
}
