import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import Attachments from './Attachments';
import Comments from './Comments';

export default function TaskCard({ task, canEdit, onUpdate, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [showFiles, setShowFiles] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? '');

  const {
    attributes, listeners, setNodeRef, setActivatorNodeRef,
    transform, transition, isDragging,
  } = useSortable({ id: task.id, disabled: !canEdit || editing });

  const card = {
    background: '#fff', border: '1px solid #ddd', borderRadius: 6,
    padding: 8, marginBottom: 8,
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  async function save() {
    if (!title.trim()) return;
    const { error } = await onUpdate(task.id, { title: title.trim(), description });
    if (!error) setEditing(false);
  }

  if (editing) {
    return (
      <div ref={setNodeRef} style={card}>
        <input style={{ width: '100%' }} value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea
          style={{ width: '100%', marginTop: 4 }}
          rows={3}
          placeholder="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <button onClick={save}>Save</button>{' '}
        <button onClick={() => setEditing(false)}>Cancel</button>
      </div>
    );
  }

  return (
    <div ref={setNodeRef} style={card}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
        {canEdit && (
          <span
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            title="Drag"
            style={{ cursor: 'grab', touchAction: 'none', userSelect: 'none', padding: '0 6px', fontSize: 18, lineHeight: 1 }}
          >
            ⠿
          </span>
        )}
        <strong>{task.title}</strong>
      </div>

      {task.description && <p style={{ margin: '4px 0', fontSize: 13 }}>{task.description}</p>}

      <div style={{ marginTop: 4 }}>
        {/* Files সব member ই দেখতে পারবে (viewer সহ), upload/delete শুধু editor ও owner */}
        <button onClick={() => setShowFiles((v) => !v)}>📎 Files</button>{' '}
        <button onClick={() => setShowComments((v) => !v)}>💬 Comments</button>
        {canEdit && (
          <>
            {' '}
            <button onClick={() => setEditing(true)}>Edit</button>{' '}
            <button onClick={() => window.confirm('Task মুছবে?') && onDelete(task.id)}>
              Delete
            </button>
          </>
        )}
      </div>

      {showFiles && <Attachments task={task} canEdit={canEdit} />}
      {showComments && <Comments task={task} />}
    </div>
  );
}