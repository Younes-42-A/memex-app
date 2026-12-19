import type { interfaceText } from '../i18n'

type NotificationsProps = {
  text: typeof interfaceText.en
}

export default function Notifications({ text }: NotificationsProps) {
  return (
    <section className="notifications-page" aria-labelledby="notifications-title">
      <div className="notifications-heading">
        <div>
          <p className="section-kicker">{text.notifications}</p>
          <h1 id="notifications-title">{text.notifications}</h1>
          <p>{text.notificationsPageIntro}</p>
        </div>
      </div>

      <div className="notifications-empty">
        <span className="notifications-empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" />
            <path d="M10 21h4" />
          </svg>
        </span>
        <strong>{text.notificationsEmpty}</strong>
        <p>{text.notificationsEmptyHelp}</p>
      </div>
    </section>
  )
}
