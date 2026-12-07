import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

const MAX_MB = 2;

export default function AvatarUpload() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase
      .from('profiles')
      .select('full_name, avatar_url')
      .eq('id', user.id)
      .single()
      .then(({ data }) => setProfile(data));
  }, [user.id]);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) return setError('শুধু ছবি দাও');
    if (file.size > MAX_MB * 1024 * 1024) return setError(`ছবি ${MAX_MB}MB এর কম হতে হবে`);

    setError('');
    setBusy(true);

    // প্রতিবার একই path এ overwrite হয়, তাই storage এ পুরনো ছবি জমে না
    const path = `${user.id}/avatar`;
    const { error: upErr } = await supabase.storage
      .from('avatars')
      .upload(path, file, { upsert: true, contentType: file.type });
    if (upErr) {
      setBusy(false);
      return setError(upErr.message);
    }

    const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
    // ?v= দিলে browser পুরনো cached ছবি না দেখিয়ে নতুনটা আনবে
    const url = `${pub.publicUrl}?v=${Date.now()}`;

    const { error: dbErr } = await supabase
      .from('profiles')
      .update({ avatar_url: url })
      .eq('id', user.id);

    setBusy(false);
    if (dbErr) return setError(dbErr.message);
    setProfile((p) => ({ ...p, avatar_url: url }));
  }

  const initial = (profile?.full_name || user.email || '?')[0].toUpperCase();

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <label style={{ cursor: 'pointer' }} title="ছবি বদলাতে click করো">
        {profile?.avatar_url ? (
          <img
            src={profile.avatar_url}
            alt="avatar"
            style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover', display: 'block' }}
          />
        ) : (
          <div
            style={{
              width: 44, height: 44, borderRadius: '50%', background: '#cfd8dc',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold',
            }}
          >
            {initial}
          </div>
        )}
        <input type="file" accept="image/*" hidden onChange={handleFile} disabled={busy} />
      </label>
      <div style={{ fontSize: 13 }}>
        <div>{profile?.full_name || user.email}</div>
        {busy && <small>Uploading...</small>}
        {error && <small style={{ color: 'red' }}>{error}</small>}
      </div>
    </div>
  );
}