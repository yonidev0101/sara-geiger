import Link from 'next/link';

/** "מבית YoniDev": the maker's credit, linking to yonidev.dev. */
export function MadeBy() {
  return (
    <a className="by" href="https://yonidev.dev" target="_blank" rel="noopener" aria-label="מבית YoniDev, פתיחת האתר">
      <span>מבית</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/yonidev.svg" alt="YoniDev" width={88} height={22} />
    </a>
  );
}

/** The quiet line at the bottom of a page: privacy, and who made the site. */
export function SiteFooter({ privacy = true }: { privacy?: boolean }) {
  return (
    <footer className="site-foot">
      {privacy && <Link href="/privacy" className="privacy-link">פרטיות ושמירת מידע</Link>}
      <MadeBy />
    </footer>
  );
}
