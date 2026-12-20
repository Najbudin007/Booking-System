import { Spinner } from '../../../components/ui/Spinner';
import { ticketQrPayload, useTicketQr } from '../hooks/useTicketQr';
import './TicketPass.css';

type Props = {
  bookingId: string;
  label: string;
};

export function TicketPass({ bookingId, label }: Props) {
  const qrDataUrl = useTicketQr(ticketQrPayload(bookingId, label));

  return (
    <article className="ticket-pass">
      <div className="ticket-pass-info">
        <p className="ticket-pass-caption">Admit one</p>
        <p className="ticket-pass-label">{label}</p>
        <p className="ticket-pass-ref">Booking {bookingId.slice(0, 8)}</p>
        {qrDataUrl ? (
          <a className="ticket-pass-download" href={qrDataUrl} download={`encore-ticket-${label}.png`}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M10 3v9m-4-4 4 4 4-4M4 15.5h12" fill="none" stroke="currentColor" strokeWidth="1.75" />
            </svg>
            Download QR
          </a>
        ) : (
          <span className="ticket-pass-making">Making QR code...</span>
        )}
      </div>
      <div className="ticket-pass-qr">
        {qrDataUrl ? (
          <img src={qrDataUrl} alt={`QR code for ticket ${label}`} width={128} height={128} />
        ) : (
          <Spinner label={`Making the QR code for ${label}`} />
        )}
      </div>
    </article>
  );
}
