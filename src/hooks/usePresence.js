import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

export function usePresence(boardId, enabled) {
  const { user } = useAuth();
  const [online, setOnline] = useState([]);

  useEffect(() => {
    if (!enabled) return;

    const channel = supabase.channel(`presence-${boardId}`, {
      config: { presence: { key: user.id } },
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        setOnline(
          Object.entries(state).map(([id, metas]) => ({ id, name: metas[0].name }))
        );
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ name: user.user_metadata?.full_name || user.email });
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [boardId, enabled, user.id]);

  return online;
}