import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

const ORDER = { owner: 0, editor: 1, viewer: 2 };

export default function MemberList({ boardId, role, onClose }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isOwner = role === 'owner';

  const [members, setMembers] = useState([]);
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('editor');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { type: 'ok' | 'error', text }

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('board_members')
      .select('user_id, role, profiles(full_name, email, avatar_url)')
      .eq('board_id', boardId);

    if (error) return setMessage({ type: 'error', text: error.message });
    setMembers([...data].sort((a, b) => ORDER[a.role] - ORDER[b.role]));
  }, [boardId]);

  useEffect(() => {
    load();
  }, [load]);

  // কেউ member যোগ/বদল/বাদ হলে তালিকা নিজে নিজে refresh হবে
  useEffect(() => {
    const channel = supabase
      .channel(`members-${boardId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'board_members', filter: `board_id=eq.${boardId}` },
        () => load()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [boardId, load]);

  async function handleInvite(e) {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setMessage(null);

    const { error } = await supabase.rpc('invite_member', {
      b_id: boardId,
      member_email: email.trim(),
      member_role: inviteRole,
    });

    setBusy(false);
    if (error) return setMessage({ type: 'error', text: error.message });
    setEmail('');
    setMessage({ type: 'ok', text: 'Member যোগ হয়েছে ✅' });
    load();
  }

  async function changeRole(userId, newRole) {
    setMessage(null);
    // RLS আটকালে error আসে না, শুধু 0 row বদলায়, তাই count দেখছি
    const { error, count } = await supabase
      .from('board_members')
      .update({ role: newRole }, { count: 'exact' })
      .eq('board_id', boardId)
      .eq('user_id', userId);

    if (error || !count) {
      return setMessage({ type: 'error', text: error?.message || 'Role বদলানো যায়নি (permission নেই)' });
    }
    load();
  }

  async function removeMember(member) {
    const isSelf = member.user_id === user.id;
    const who = member.profiles?.full_name || member.profiles?.email || 'এই member';
    const question = isSelf ? 'এই board ছেড়ে চলে যাবে?' : `${who} কে board থেকে বাদ দেবে?`;
    if (!window.confirm(question)) return;

    setMessage(null);
    const { error, count } = await supabase
      .from('board_members')
      .delete({ count: 'exact' })
      .eq('board_id', boardId)
      .eq('user_id', member.user_id);

    if (error || !count) {
      return setMessage({ type: 'error', text: error?.message || 'বাদ দেওয়া যায়নি (permission নেই)' });
    }
    if (isSelf) return navigate('/');
    load();
  }

  const overlay = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50,
  };
  const panel = {
    background: '#fff', borderRadius: 8, padding: 20, width: 460,
    maxWidth: '92vw', maxHeight: '85vh', overflowY: 'auto',
  };

  return (
    <div style={overlay} onClick={onClose}>
      <div style={panel} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>Members</h2>
          <button onClick={onClose}>✕</button>
        </div>

        <ul style={{ listStyle: 'none', padding: 0, margin: '16px 0', display: 'grid', gap: 10 }}>
          {members.map((m) => {
            const p = m.profiles;
            const isSelf = m.user_id === user.id;
            const label = p?.full_name || p?.email || 'Unknown';

            return (
              <li key={m.user_id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {p?.avatar_url ? (
                  <img
                    src={p.avatar_url}
                    alt=""
                    style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover' }}
                  />
                ) : (
                  <div
                    style={{
                      width: 32, height: 32, borderRadius: '50%', background: '#cfd8dc',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold',
                    }}
                  >
                    {label[0].toUpperCase()}
                  </div>
                )}

                <div style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {label} {isSelf && <em>(you)</em>}
                  </div>
                  {p?.full_name && <small style={{ color: '#777' }}>{p.email}</small>}
                </div>

                {/* owner অন্য কারো role বদলাতে পারবে, owner এর role বদলানো যাবে না */}
                {isOwner && m.role !== 'owner' ? (
                  <select value={m.role} onChange={(e) => changeRole(m.user_id, e.target.value)}>
                    <option value="editor">editor</option>
                    <option value="viewer">viewer</option>
                  </select>
                ) : (
                  <span style={{ background: '#eef', borderRadius: 10, padding: '2px 8px', fontSize: 12 }}>
                    {m.role}
                  </span>
                )}

                {m.role !== 'owner' && (isOwner || isSelf) && (
                  <button onClick={() => removeMember(m)}>{isSelf ? 'Leave' : 'Remove'}</button>
                )}
              </li>
            );
          })}
        </ul>

        {isOwner && (
          <form onSubmit={handleInvite} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input
              type="email"
              style={{ flex: 1, minWidth: 160 }}
              placeholder="Invite by email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
              <option value="editor">editor</option>
              <option value="viewer">viewer</option>
            </select>
            <button disabled={busy}>{busy ? 'Adding...' : 'Invite'}</button>
          </form>
        )}

        <p style={{ fontSize: 12, color: '#777', marginBottom: 0 }}>
          editor: task ও file বদলাতে পারে · viewer: শুধু দেখতে পারে
        </p>

        {message && (
          <p style={{ color: message.type === 'error' ? 'red' : 'green', marginBottom: 0 }}>
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}