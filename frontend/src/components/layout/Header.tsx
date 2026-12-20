import ticketIcon from '../../assets/icons/ticket.svg';
import { UserMenu } from './UserMenu';
import './Header.css';

export type Page = 'book' | 'my-tickets';

type Props = {
  page: Page;
  onChangePage: (page: Page) => void;
  userId: string;
  users: string[];
  onSwitchUser: (userId: string) => void;
};

const pages: { id: Page; label: string }[] = [
  { id: 'book', label: 'Book tickets' },
  { id: 'my-tickets', label: 'My tickets' },
];

export function Header({ page, onChangePage, userId, users, onSwitchUser }: Props) {
  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <div className="brand">
          <img src={ticketIcon} alt="" width={32} height={32} />
          <span className="brand-name">Encore</span>
          <span className="brand-tag">Tickets</span>
        </div>
        <nav className="site-nav" aria-label="Main">
          {pages.map((item) => (
            <button
              key={item.id}
              type="button"
              className="site-nav-link"
              aria-current={item.id === page ? 'page' : undefined}
              onClick={() => onChangePage(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <UserMenu userId={userId} users={users} onSwitchUser={onSwitchUser} />
      </div>
    </header>
  );
}
