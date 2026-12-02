'use client';

export function PrintButton() {
  return (
    <div className="print-bar">
      <button className="btn" onClick={() => window.print()}>הדפסה</button>
      <button className="btn btn-ghost" onClick={() => (history.length > 1 ? history.back() : window.close())}>חזרה</button>
    </div>
  );
}
