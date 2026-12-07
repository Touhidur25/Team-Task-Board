import { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import TaskCard from './TaskCard';

export default function Column({
  column, tasks, canEdit,
  onAddTask, onUpdateTask, onDeleteTask, onRename, onDelete,
}) {
  const [newTitle, setNewTitle] = useState('');
  const { setNodeRef } = useDroppable({ id: column.id });

  async function handleAdd(e) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const { error } = await onAddTask(column.id, newTitle.trim());
    if (!error) setNewTitle('');
  }

  function handleRename() {
    const t = window.prompt('Column name', column.title);
    if (t && t.trim() && t.trim() !== column.title) onRename(column.id, t.trim());
  }

  function handleDelete() {
    if (window.confirm('Column আর এর সব task মুছে যাবে। নিশ্চিত?')) onDelete(column.id);
  }

  return (
    <div style={{ background: '#f1f2f4', borderRadius: 8, padding: 10, width: 280, flexShrink: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <h3 style={{ margin: 0 }}>{column.title}</h3>
        {canEdit && (
          <span>
            <button onClick={handleRename}>✏️</button>{' '}
            <button onClick={handleDelete}>🗑️</button>
          </span>
        )}
      </div>

      {/* এই div টাই drop এর জায়গা; minHeight থাকায় খালি column এও drop করা যায় */}
      <div ref={setNodeRef} style={{ minHeight: 40 }}>
        <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          {tasks.map((t) => (
            <TaskCard key={t.id} task={t} canEdit={canEdit} onUpdate={onUpdateTask} onDelete={onDeleteTask} />
          ))}
        </SortableContext>
      </div>

      {canEdit && (
        <form onSubmit={handleAdd} style={{ display: 'flex', gap: 4 }}>
          <input
            style={{ flex: 1 }}
            placeholder="+ Add task"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
          <button>Add</button>
        </form>
      )}
    </div>
  );
}