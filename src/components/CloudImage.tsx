import React, { useEffect, useState } from 'react';
import { resolveIncidentImage } from '../config/firebase';

interface CloudImageProps {
  src?: string | null;
  alt?: string;
  className?: string;
  onClick?: (resolvedUrl: string) => void;
}

/**
 * Component hiển thị ảnh minh chứng hỗ trợ cả URL/base64 truyền thống lẫn tham chiếu `cloud:img_...`
 * đã được tách ra document riêng trên Firestore để tránh giới hạn 1 MiB.
 */
export const CloudImage: React.FC<CloudImageProps> = ({
  src,
  alt = 'Minh chứng',
  className = '',
  onClick,
}) => {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() => {
    if (!src) return null;
    return src.startsWith('cloud:') ? null : src;
  });
  const [loading, setLoading] = useState<boolean>(() => Boolean(src && src.startsWith('cloud:')));
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    if (!src) {
      setResolvedUrl(null);
      setLoading(false);
      setFailed(false);
      return;
    }
    if (!src.startsWith('cloud:')) {
      setResolvedUrl(src);
      setLoading(false);
      setFailed(false);
      return;
    }

    setLoading(true);
    setFailed(false);
    resolveIncidentImage(src)
      .then((url) => {
        if (!active) return;
        if (url) {
          setResolvedUrl(url);
        } else {
          setFailed(true);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setFailed(true);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [src]);

  if (!src) return null;

  if (loading) {
    return (
      <div className={`flex items-center justify-center bg-slate-100 text-slate-500 text-xs font-medium rounded-xl p-4 animate-pulse ${className}`}>
        Đang tải ảnh minh chứng...
      </div>
    );
  }

  if (failed || !resolvedUrl) {
    return (
      <div className={`flex items-center justify-center bg-slate-100 text-slate-400 text-xs font-medium rounded-xl p-4 ${className}`}>
        Không thể tải ảnh minh chứng
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      className={className}
      onClick={onClick ? () => onClick(resolvedUrl) : undefined}
    />
  );
};
