import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const BUCKET = 'attachments';
const MAX_MB = 10;
const isImage = (name) => /\.(png|jpe?g|gif|webp)$/i.test(name);

// private bucket এর file দেখানোর জন্য signed URL (১ ঘণ্টা বৈধ) লাগে
async function withSignedUrls(rows) {
  if (rows.length === 0) return [];
  const { data } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls(rows.map((r) => r.file_path), 3600);
  const map = Object.fromEntries((data ?? []).map((d) => [d.path, d.signedUrl]));
  return rows.map((r) => ({ ...r, url: map[r.file_path] }));
}

export default function Attachments({ task, canEdit }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const { data, error } = await supabase
        .from('attachments')
        .select('*')
        .eq('task_id', task.id)
        .order('created_at');

      if (cancelled) return;
      if (error) {
        setError(error.message);
        setLoading(false);
        return;
      }
      const rows = await withSignedUrls(data);
      if (!cancelled) {
        setItems(rows);
        setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [task.id]);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // একই file আবার বাছাই করা যাবে
    if (!file) return;

    if (file.size > MAX_MB * 1024 * 1024) {
      return setError(`ফাইল ${MAX_MB}MB এর বেশি হতে পারবে না`);
    }

    setError('');
    setBusy(true);

    // path: board_id/task_id/uuid-filename (storage policy প্রথম folder থেকে board_id নেয়)
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${task.board_id}/${task.id}/${crypto.randomUUID()}-${safeName}`;

    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file);
    if (upErr) {
      setBusy(false);
      return setError(upErr.message);
    }

    const { data, error: dbErr } = await supabase
      .from('attachments')
      .insert({
        board_id: task.board_id,
        task_id: task.id,
        file_path: path,
        file_name: file.name,
      })
      .select()
      .single();

    if (dbErr) {
      // database এ save না হলে storage এ পড়ে থাকা file মুছে দাও
      await supabase.storage.from(BUCKET).remove([path]);
      setBusy(false);
      return setError(dbErr.message);
    }

    const [row] = await withSignedUrls([data]);
    setItems((prev) => [...prev, row]);
    setBusy(false);
  }

  async function handleDelete(item) {
    if (!window.confirm(`"${item.file_name}" মুছে ফেলবে?`)) return;
    setError('');

    const { data: removed, error: sErr } = await supabase.storage
      .from(BUCKET)
      .remove([item.file_path]);

    // RLS আটকালে Supabase error না দিয়ে খালি array ফেরত দেয়, তাই দুটোই check করছি
    if (sErr || !removed?.length) {
      return setError(sErr?.message || 'File মুছতে পারোনি (permission নেই)');
    }

    const { error: dErr } = await supabase
      .from('attachments')
      .delete()
      .eq('id', item.id);
    if (dErr) return setError(dErr.message);

    setItems((prev) => prev.filter((i) => i.id !== item.id));
  }

  return (
    <div style={{ marginTop: 8, borderTop: '1px solid #eee', paddingTop: 8, fontSize: 13 }}>
      {loading && <p style={{ margin: 0 }}>Loading files...</p>}
      {!loading && items.length === 0 && (
        <p style={{ margin: 0, color: '#777' }}>কোনো file নেই।</p>
      )}

      {items.map((item) => (
        <div key={item.id} style={{ marginBottom: 6 }}>
          {isImage(item.file_name) && item.url && (
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              <img
                src={item.url}
                alt={item.file_name}
                style={{ width: '100%', maxHeight: 120, objectFit: 'cover', borderRadius: 4 }}
              />
            </a>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              📄 {item.file_name}
            </a>
            {canEdit && <button onClick={() => handleDelete(item)}>✕</button>}
          </div>
        </div>
      ))}

      {canEdit && (
        <label style={{ display: 'block', marginTop: 4 }}>
          <input type="file" onChange={handleFile} disabled={busy} />
          {busy && <span> Uploading...</span>}
        </label>
      )}
      {error && <p style={{ color: 'red', margin: '4px 0 0' }}>{error}</p>}
    </div>
  );
}