import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

// What the venue scans: the booking id finds the booking, the label says which seat. The UUID is
// hard to guess, but anyone with a screenshot can copy it, so production would sign this.
export function ticketQrPayload(bookingId: string, label: string): string {
  return `ENCORE|${bookingId}|${label}`;
}

// Returns a PNG data URL, which works both as an <img> source and as a download link.
export function useTicketQr(payload: string): string | null {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    QRCode.toDataURL(payload, { width: 320, margin: 2, errorCorrectionLevel: 'M' }).then(setDataUrl);
  }, [payload]);

  return dataUrl;
}
