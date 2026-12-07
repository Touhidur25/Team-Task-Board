import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import { useBoardData } from '../hooks/useBoardData';
import { usePresence } from '../hooks/usePresence';
import Column from '../components/Column';
import MemberList from '../components/MemberList';

const withAlert = (fn) => async (...args) => {
  const res = await fn(...args);
  if (res?.error) alert(res.error.message);
  return res;
};

export default function Board() {
  const { boardId } = useParams();
  const {
    board, columns, tasks, role, loading, error, canEdit, live,
    addColumn, renameColumn, deleteColumn, addTask, updateTask, deleteTask,
    setTasks, commitMove,
  } = useBoardData(boardId);

  const online = usePresence(boardId, !!board);

  const [colTitle, setColTitle] = useState('');
  const [activeId, setActiveId] = useState(null);
  const [showMembers, setShowMembers] = useState(false);

  // ৫px না নড়লে drag শুরু হবে না, তাই সাধারণ click ঠিকমতো কাজ করে
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  if (loading) return <p style={{ padding: 24 }}>Loading...</p>;
  if (error) {
    return (
      <div style={{ padding: 24 }}>
        <Link to="/">← Back</Link>
        <p style={{ color: 'red' }}>{error}</p>
      </div>
    );
  }

  const activeTask = tasks.find((t) => t.id === activeId);

  async function handleAddColumn(e) {
    e.preventDefault();
    if (!colTitle.trim()) return;
    const { error } = await withAlert(addColumn)(colTitle.trim());
    if (!error) setColTitle('');
  }

  // এক column থেকে অন্য column এর উপর দিয়ে নিয়ে গেলে সাথে সাথে সেখানে সরে যাবে
  function handleDragOver({ active, over }) {
    if (!over) return;
    const dragged = tasks.find((t) => t.id === active.id);
    if (!dragged) return;

    const overIsColumn = columns.some((c) => c.id === over.id);
    const overTask = tasks.find((t) => t.id === over.id);
    const targetColumnId = overIsColumn ? over.id : overTask?.column_id;

    if (!targetColumnId || dragged.column_id === targetColumnId) return;

    setTasks((prev) => {
      const moved = { ...prev.find((t) => t.id === active.id), column_id: targetColumnId };
      const rest = prev.filter((t) => t.id !== active.id);
      const insertAt = overIsColumn
        ? rest.length
        : rest.findIndex((t) => t.id === over.id);
      rest.splice(insertAt, 0, moved);
      return rest;
    });
  }

  async function handleDragEnd({ active, over }) {
    setActiveId(null);
    if (!over) return;

    const dragged = tasks.find((t) => t.id === active.id);
    const overTask = tasks.find((t) => t.id === over.id);

    let next = tasks;
    if (overTask && overTask.id !== dragged.id && overTask.column_id === dragged.column_id) {
      const from = tasks.findIndex((t) => t.id === active.id);
      const to = tasks.findIndex((t) => t.id === over.id);
      next = arrayMove(tasks, from, to);
    }

    const { error } = await commitMove(next, active.id);
    if (error) alert(error.message);
  }

  return (
    <div style={{ padding: 24 }}>
      <Link to="/">← Back</Link>
      <h1>
        {board.title}{' '}
        <small style={{ fontSize: 14, color: '#666' }}>({role})</small>
      </h1>

      <div
        style={{
          display: 'flex', gap: 12, alignItems: 'center',
          marginBottom: 12, fontSize: 13, flexWrap: 'wrap',
        }}
      >
        <span style={{ color: live ? 'green' : 'gray' }}>
          ● {live ? 'Live' : 'Connecting...'}
        </span>
        <span>Online:</span>
        {online.map((u) => (
          <span
            key={u.id}
            style={{ background: '#e8f0fe', borderRadius: 12, padding: '2px 10px' }}
          >
            {u.name}
          </span>
        ))}
        <button onClick={() => setShowMembers(true)} style={{ marginLeft: 'auto' }}>
          👥 Members
        </button>
      </div>

      {canEdit && (
        <form
          onSubmit={handleAddColumn}
          style={{ display: 'flex', gap: 8, marginBottom: 16 }}
        >
          <input
            placeholder="New column (e.g. To Do)"
            value={colTitle}
            onChange={(e) => setColTitle(e.target.value)}
          />
          <button>Add column</button>
        </form>
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={({ active }) => setActiveId(active.id)}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', overflowX: 'auto' }}>
          {columns.map((col) => (
            <Column
              key={col.id}
              column={col}
              tasks={tasks.filter((t) => t.column_id === col.id)}
              canEdit={canEdit}
              onAddTask={withAlert(addTask)}
              onUpdateTask={withAlert(updateTask)}
              onDeleteTask={withAlert(deleteTask)}
              onRename={withAlert(renameColumn)}
              onDelete={withAlert(deleteColumn)}
            />
          ))}
        </div>

        <DragOverlay>
          {activeTask ? (
            <div
              style={{
                background: '#fff', border: '1px solid #999', borderRadius: 6,
                padding: 8, width: 260, boxShadow: '0 4px 12px rgba(0,0,0,.25)',
              }}
            >
              <strong>{activeTask.title}</strong>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {showMembers && (
        <MemberList boardId={boardId} role={role} onClose={() => setShowMembers(false)} />
      )}
    </div>
  );
}