import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/library';

type BarcodeScannerProps = {
  onDetected: (text: string) => void;
};

export default function BarcodeScanner({ onDetected }: BarcodeScannerProps) {
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const readerRef = useRef<BrowserMultiFormatReader | null>(null);
  const lastScanRef = useRef<{ text: string; time: number }>({ text: '', time: 0 });
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;

  useEffect(() => {
    if (!cameraOn) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    const reader = new BrowserMultiFormatReader();
    readerRef.current = reader;

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then(() => {
        if (cancelled) return;
        return reader.decodeFromConstraints(
          { video: { facingMode: 'environment' } },
          video,
          (result) => {
            if (!result) return;
            const text = result.getText().trim();
            if (!text) return;
            const now = Date.now();
            if (lastScanRef.current.text === text && now - lastScanRef.current.time < 2000) return;
            lastScanRef.current = { text, time: now };
            onDetectedRef.current(text);
          }
        );
      })
      .catch(() => {
        if (!cancelled) {
          setCameraError('Tidak dapat mengakses kamera. Berikan izin kamera pada browser dan pastikan halaman dibuka melalui HTTPS.');
        }
      });

    return () => {
      cancelled = true;
      reader.reset();
      readerRef.current = null;
      const stream = video.srcObject as MediaStream | null;
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
  }, [cameraOn]);

  return (
    <div>
      {cameraError && (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{cameraError}</p>
      )}
      {!cameraOn ? (
        <button
          type="button"
          onClick={() => {
            setCameraError(null);
            setCameraOn(true);
          }}
          className="w-full rounded-lg border-2 border-dashed border-navy-300 px-4 py-6 text-sm font-medium text-navy-700 hover:border-navy-500 hover:bg-navy-50"
        >
          Buka Kamera untuk Scan Paket
        </button>
      ) : (
        <div>
          <div className="relative overflow-hidden rounded-lg border border-navy-200 bg-black">
            <video ref={videoRef} className="w-full" playsInline muted />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-40 w-4/5 rounded-lg border-2 border-green-400/80" />
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCameraOn(false)}
            className="mt-3 w-full rounded-lg border border-navy-300 px-4 py-2 text-sm font-medium text-navy-700 hover:bg-navy-50"
          >
            Tutup Kamera
          </button>
        </div>
      )}
    </div>
  );
}
