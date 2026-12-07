import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

// comment এর সাথে লেখকের নাম/ছবিও আনা হয় (comments.user_id → profiles)
const SELECT = '*, profiles(full_name, email, avatar_url)';

const formatTime = (iso) =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });

export default function Comments({ task }) {
  const { user } = useAuth();
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    supabase
      .from('comments')
      .select(SELECT)
      .eq('task_id', task.id)
      .order('created_at')
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError(error.message);
        else setComments(data);
        setLoading(false);
      });

    // অন্য কেউ comment দিলে বা মুছলে সাথে সাথে দেখা যাবে
    const channel = supabase
      .channel(`comments-${task.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'comments', filter: `task_id=eq.${task.id}` },
        async (payload) => {
          // event এ লেখকের profile থাকে না, তাই row টা embed সহ আবার আনছি
          const { data } = await supabase
            .from('comments')
            .select(SELECT)
            .eq('id', payload.new.id)
            .single();
          if (!data || cancelled) return;
          setComments((prev) => (prev.some((c) => c.id === data.id) ? prev : [...prev, data]));
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'comments' },
        (payload) => {
          setComments((prev) => prev.filter((c) => c.id !== payload.old.id));
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [task.id]);

  // নতুন comment এলে নিচে scroll করে
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [comments.length]);

  async function handleSubmit(e) {
    e.preventDefault();
    const text = body.trim();
    if (!text) return;

    setBusy(true);
    setError('');
    // user_id দিতে হয় না, database এর default auth.uid() বসিয়ে দেয়
    const { data, error } = await supabase
      .from('comments')
      .insert({ board_id: task.board_id, task_id: task.id, body: text })
      .select(SELECT)
      .single();
    setBusy(false);

    if (error) return setError(error.message);
    setComments((prev) => (prev.some((c) => c.id === data.id) ? prev : [...prev, data]));
    setBody('');
  }

  async function handleDelete(id) {
    if (!window.confirm('Comment মুছবে?')) return;
    setError('');
    // RLS আটকালে error আসে না, শুধু 0 row মোছে, তাই count দেখছি
    const { error, count } = await supabase
      .from('comments')
      .delete({ count: 'exact' })
      .eq('id', id);

    if (error || !count) {
      return setError(error?.message || 'মুছতে পারোনি (permission নেই)');
    }
    setComments((prev) => prev.filter((c) => c.id !== id));
  }

  return (
    <div style={{ marginTop: 8, borderTop: '1px solid #eee', paddingTop: 8, fontSize: 13 }}>
      {loading && <p style={{ margin: 0 }}>Loading comments...</p>}
      {!loading && comments.length === 0 && (
        <p style={{ margin: 0, color: '#777' }}>এখনো কোনো comment নেই।</p>
      )}

      <div ref={listRef} style={{ maxHeight: 180, overflowY: 'auto', display: 'grid', gap: 8 }}>
        {comments.map((c) => {
          const name = c.profiles?.full_name || c.profiles?.email || 'Unknown';
          return (
            <div key={c.id} style={{ background: '#f6f7f8', borderRadius: 6, padding: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ fontSize: 12 }}>{name}</strong>
                <small style={{ color: '#888' }}>{formatTime(c.created_at)}</small>
              </div>
              <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{c.body}</div>
              {c.user_id === user.id && (
                <button
                  onClick={() => handleDelete(c.id)}
                  style={{ fontSize: 11, marginTop: 2 }}
                >
                  Delete
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* viewer ও comment করতে পারে (comments এর insert policy তে member হলেই চলে) */}
      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 4, marginTop: 8 }}>
        <input
          style={{ flex: 1 }}
          placeholder="Write a comment..."
          value={body}
          maxLength={1000}
          onChange={(e) => setBody(e.target.value)}
        />
        <button disabled={busy}>{busy ? '...' : 'Send'}</button>
      </form>
      {error && <p style={{ color: 'red', margin: '4px 0 0' }}>{error}</p>}
    </div>
  );
}