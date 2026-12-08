import { useEffect, useState } from "react";
import api from "../services/api";

const blobCache = new Map();

export function resolveDirectImageUrl(src) {
  if (!src) return "";
  if (
    src.startsWith("blob:") ||
    src.startsWith("data:") ||
    src.startsWith("http://") ||
    src.startsWith("https://")
  ) {
    return src;
  }
  if (src.startsWith("/hardware-accessories/")) return src;
  const base = (api?.defaults?.baseURL || "").replace(/\/api\/?$/, "");
  return `${base}/${src.replace(/^\/+/, "")}`;
}

export default function DriveImage({ src, alt = "", fallback = null, ...imgProps }) {
  const [resolvedUrl, setResolvedUrl] = useState(() => {
    if (!src) return "";
    if (src.includes("/api/files/drive/")) return blobCache.get(src) || "";
    return resolveDirectImageUrl(src);
  });

  useEffect(() => {
    let active = true;
    if (!src) {
      setResolvedUrl("");
      return undefined;
    }

    const match = String(src).match(/\/api\/files\/drive\/([a-zA-Z0-9_-]+)/);
    if (!match) {
      setResolvedUrl(resolveDirectImageUrl(src));
      return undefined;
    }

    const driveId = match[1];
    if (blobCache.has(driveId)) {
      setResolvedUrl(blobCache.get(driveId));
      return undefined;
    }

    api
      .get(`/files/drive/${driveId}`, { responseType: "blob", timeout: 60000 })
      .then((res) => {
        if (!active) return;
        const objUrl = URL.createObjectURL(res.data);
        blobCache.set(driveId, objUrl);
        setResolvedUrl(objUrl);
      })
      .catch(() => {
        if (active) setResolvedUrl("");
      });

    return () => {
      active = false;
    };
  }, [src]);

  if (!resolvedUrl) return fallback;
  return <img src={resolvedUrl} alt={alt} {...imgProps} />;
}
