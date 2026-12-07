import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

export function useBoards() {
  const [boards, setBoards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchBoards = useCallback(async () => {
    const { data, error } = await supabase
      .from('boards')
      .select('id, title, owner_id, created_at')
      .order('created_at', { ascending: false });

    if (error) setError(error.message);
    else setBoards(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchBoards();
  }, [fetchBoards]);

  async function createBoard(title) {
    // owner_id দিতে হবে না, database এর default auth.uid() বসিয়ে দেবে
    const { data, error } = await supabase
      .from('boards')
      .insert({ title })
      .select()
      .single();

    if (error) return { error };
    setBoards((prev) => [data, ...prev]);
    return { data };
  }

  async function deleteBoard(id) {
    const { error } = await supabase.from('boards').delete().eq('id', id);
    if (error) return { error };
    setBoards((prev) => prev.filter((b) => b.id !== id));
    return {};
  }

  return { boards, loading, error, createBoard, deleteBoard };
}