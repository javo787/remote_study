import { parentLinks } from "@/server/dal/attendance.dal";

export default async function ParentsPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const rows = await parentLinks((await params).sessionId);
  if (!rows) return <p className="p-4">WhatsApp ещё не настроен.</p>;
  return (
    <div className="space-y-3 p-4">
      <p>Скопируйте ссылку и отправьте родителю. Он откроет её и нажмёт «Отправить».</p>
      {rows.map((r) => (
        <div key={r.id} className="rounded-lg border p-3">
          <p className="font-medium">{r.name} · родителей: {r.linked}</p>
          <p className="select-all break-all text-sm">{r.url}</p>
        </div>
      ))}
    </div>
  );
}
