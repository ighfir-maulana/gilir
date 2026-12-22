/** Pratinjau pesan seperti tampil di WhatsApp: *teks* menjadi tebal, baris Arab rata kanan. */
export function WaPreview({ text }: { text: string }) {
  return (
    <div className="rounded-xl bg-chat p-4 text-[0.9375rem] text-ink">
      {text.split('\n').map((line, i) => (
        <p key={i} dir="auto" className="min-h-[1.5em] wrap-anywhere">
          {line
            .split(/(\*[^*]+\*)/)
            .map((part, j) =>
              /^\*[^*]+\*$/.test(part) ? <strong key={j}>{part.slice(1, -1)}</strong> : part,
            )}
        </p>
      ))}
    </div>
  );
}
