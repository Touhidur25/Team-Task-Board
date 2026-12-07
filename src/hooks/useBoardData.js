import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

const GAP = 1000;
const nextPos = (items) =>
  items.length ? Math.max(...items.map((i) => i.position)) + GAP : GAP;
const byPosition = (a, b) => a.position - b.position;

export function useBoardData(boardId) {
  const { user } = useAuth();
  const [board, setBoard] = useState(null);
  const [columns, setColumns] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [live, setLive] = useState(false);

  // ---------- Initial load ----------
  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      const [b, c, t, m] = await Promise.all([
        supabase.from('boards').select('*').eq('id', boardId).single(),
        supabase.from('columns').select('*').eq('board_id', boardId).order('position'),
        supabase.from('tasks').select('*').eq('board_id', boardId).order('position'),
        supabase
          .from('board_members')
          .select('role')
          .eq('board_id', boardId)
          .eq('user_id', user.id)
          .single(),
      ]);
      if (cancelled) return;

      if (b.error) {
        setError('Board পাওয়া যায়নি, অথবা তোমার access নেই।');
      } else {
        setBoard(b.data);
        setColumns(c.data ?? []);
        setTasks(t.data ?? []);
        setRole(m.data?.role ?? null);
      }
      setLoading(false);
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [boardId, user.id]);

  // ---------- Realtime ----------
  useEffect(() => {
    const channel = supabase
      .channel(`board-${boardId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks', filter: `board_id=eq.${boardId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setTasks((prev) => prev.filter((t) => t.id !== payload.old.id));
            return;
          }
          const row = payload.new;
          setTasks((prev) => {
            const exists = prev.some((t) => t.id === row.id);
            const next = exists
              ? prev.map((t) => (t.id === row.id ? row : t))
              : [...prev, row];
            return next.sort(byPosition);
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'columns', filter: `board_id=eq.${boardId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const id = payload.old.id;
            setColumns((prev) => prev.filter((c) => c.id !== id));
            setTasks((prev) => prev.filter((t) => t.column_id !== id));
            return;
          }
          const row = payload.new;
          setColumns((prev) => {
            const exists = prev.some((c) => c.id === row.id);
            const next = exists
              ? prev.map((c) => (c.id === row.id ? row : c))
              : [...prev, row];
            return next.sort(byPosition);
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'board_members', filter: `board_id=eq.${boardId}` },
        async (payload) => {
          // আমার নিজের role বদলালে সাথে সাথে UI বদলাবে
          if (payload.eventType === 'UPDATE' && payload.new.user_id === user.id) {
            setRole(payload.new.role);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'board_members' },
        async (payload) => {
          // DELETE event এ filter চলে না, তাই আমার membership এর delete হলে সত্যিই এই board থেকে বাদ পড়েছি কিনা যাচাই করি
          if (payload.old.user_id !== user.id) return;
          const { data } = await supabase
            .from('board_members')
            .select('role')
            .eq('board_id', boardId)
            .eq('user_id', user.id)
            .maybeSingle();
          if (!data) setError('তোমাকে এই board থেকে সরিয়ে দেওয়া হয়েছে।');
        }
      )
      .subscribe((status) => setLive(status === 'SUBSCRIBED'));

    return () => {
      supabase.removeChannel(channel);
    };
  }, [boardId, user.id]);

  // ---------- Columns ----------
  async function addColumn(title) {
    const { data, error } = await supabase
      .from('columns')
      .insert({ board_id: boardId, title, position: nextPos(columns) })
      .select()
      .single();
    if (error) return { error };
    setColumns((prev) =>
      prev.some((c) => c.id === data.id) ? prev : [...prev, data]
    );
    return { data };
  }

  async function renameColumn(id, title) {
    const { data, error } = await supabase
      .from('columns')
      .update({ title })
      .eq('id', id)
      .select()
      .single();
    if (error) return { error };
    setColumns((prev) => prev.map((c) => (c.id === id ? data : c)));
    return { data };
  }

  async function deleteColumn(id) {
    const { error } = await supabase.from('columns').delete().eq('id', id);
    if (error) return { error };
    setColumns((prev) => prev.filter((c) => c.id !== id));
    setTasks((prev) => prev.filter((t) => t.column_id !== id));
    return {};
  }

  // ---------- Tasks ----------
  async function addTask(columnId, title) {
    const colTasks = tasks.filter((t) => t.column_id === columnId);
    const { data, error } = await supabase
      .from('tasks')
      .insert({
        board_id: boardId,
        column_id: columnId,
        title,
        position: nextPos(colTasks),
      })
      .select()
      .single();
    if (error) return { error };
    setTasks((prev) =>
      prev.some((t) => t.id === data.id) ? prev : [...prev, data]
    );
    return { data };
  }

  async function updateTask(id, patch) {
    const { data, error } = await supabase
      .from('tasks')
      .update(patch)
      .eq('id', id)
      .select()
      .single();
    if (error) return { error };
    setTasks((prev) => prev.map((t) => (t.id === id ? data : t)));
    return { data };
  }

  async function deleteTask(id) {
    const { error } = await supabase.from('tasks').delete().eq('id', id);
    if (error) return { error };
    setTasks((prev) => prev.filter((t) => t.id !== id));
    return {};
  }

  async function reloadTasks() {
    const { data } = await supabase
      .from('tasks')
      .select('*')
      .eq('board_id', boardId)
      .order('position');
    setTasks(data ?? []);
  }

  // drop এর পর: নতুন position হিসাব করে database এ save করে
  async function commitMove(nextTasks, taskId) {
    const moved = nextTasks.find((t) => t.id === taskId);
    const colTasks = nextTasks.filter((t) => t.column_id === moved.column_id);
    const i = colTasks.findIndex((t) => t.id === taskId);
    const before = colTasks[i - 1]?.position;
    const after = colTasks[i + 1]?.position;

    let position;
    if (before == null && after == null) position = GAP;
    else if (before == null) position = after / 2;
    else if (after == null) position = before + GAP;
    else position = (before + after) / 2;

    // আগে UI update (optimistic), তারপর database
    setTasks(nextTasks.map((t) => (t.id === taskId ? { ...t, position } : t)));

    const { error } = await supabase
      .from('tasks')
      .update({ column_id: moved.column_id, position })
      .eq('id', taskId);

    if (error) {
      await reloadTasks(); // fail করলে server এর অবস্থায় ফিরে যাও
      return { error };
    }
    return {};
  }

  return {
    board,
    columns,
    tasks,
    role,
    loading,
    error,
    live,
    canEdit: role === 'owner' || role === 'editor',
    addColumn,
    renameColumn,
    deleteColumn,
    addTask,
    updateTask,
    deleteTask,
    setTasks,
    commitMove,
  };
}