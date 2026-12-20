import { useEffect, useRef, useState } from 'react';
import './UserMenu.css';

type Props = {
  userId: string;
  users: string[];
  onSwitchUser: (userId: string) => void;
};

export function UserMenu({ userId, users, onSwitchUser }: Props) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Only listen while the menu is open, so a closed menu costs nothing on every click.
  useEffect(() => {
    if (!open) {
      return;
    }
    function closeOnOutsideClick(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  function chooseUser(nextUserId: string) {
    setOpen(false);
    if (nextUserId !== userId) {
      onSwitchUser(nextUserId);
    }
  }

  return (
    <div className="user-menu" ref={menuRef}>
      <button
        type="button"
        className="user-menu-trigger"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="user-menu-list"
        onClick={() => setOpen(!open)}
      >
        <Avatar name={userId} />
        <span className="user-menu-identity">
          <span className="user-menu-name">{displayName(userId)}</span>
          <span className="user-menu-caption">Mock user</span>
        </span>
        <svg className="user-menu-chevron" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M5.5 7.5 10 12l4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
        </svg>
      </button>

      {open && (
        <div className="user-menu-panel" id="user-menu-list">
          <p className="user-menu-heading">Switch user</p>
          <ul>
            {users.map((name) => (
              <li key={name}>
                <button
                  type="button"
                  className="user-menu-option"
                  aria-current={name === userId}
                  onClick={() => chooseUser(name)}
                >
                  <Avatar name={name} />
                  <span>{displayName(name)}</span>
                  {name === userId && <span className="user-menu-check">Current</span>}
                </button>
              </li>
            ))}
          </ul>
          <p className="user-menu-note">There is no login: the chosen user is sent as the X-User-Id header.</p>
        </div>
      )}
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span className="avatar" aria-hidden="true">
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

function displayName(userId: string): string {
  return userId.charAt(0).toUpperCase() + userId.slice(1);
}
