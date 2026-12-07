import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBoards } from '../hooks/useBoards';
import AvatarUpload from '../components/AvatarUpload';

export default function Dashboard() {
  const { user, signOut } = useAuth();
  const { boards, loading, error, createBoard, deleteBoard } = useBoards();
  const [title, setTitle] = useState('');
  const [formError, setFormError] = useState('');

  async function handleCreate(e) {
    e.preventDefault();
    if (!title.trim()) return;
    setFormError('');
    const { error } = await createBoard(title.trim());
    if (error) return setFormError(error.message);
    setTitle('');
  }

  async function handleDelete(id) {
    if (!window.confirm('এই board টা মুছে ফেলবে? সব task ও মুছে যাবে।')) return;
    const { error } = await deleteBoard(id);
    if (error) alert(error.message);
  }

  return (
    <div style={{ maxWidth: 640, margin: '40px auto', padding: 16 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <AvatarUpload />
        <button onClick={signOut}>Log out</button>
      </header>

      <h1>My Boards</h1>

      <form onSubmit={handleCreate} style={{ display: 'flex', gap: 8, margin: '16px 0' }}>
        <input
          style={{ flex: 1 }}
          placeholder="New board name"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button>Create</button>
      </form>
      {formError && <p style={{ color: 'red' }}>{formError}</p>}

      {loading && <p>Loading...</p>}
      {error && <p style={{ color: 'red' }}>{error}</p>}
      {!loading && boards.length === 0 && <p>এখনো কোনো board নেই। একটা বানাও!</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
        {boards.map((b) => (
          <li
            key={b.id}
            style={{
              border: '1px solid #ccc', borderRadius: 8, padding: 12,
              display: 'flex', justifyContent: 'space-between',
            }}
          >
            <Link to={`/boards/${b.id}`}>{b.title}</Link>
            {b.owner_id === user.id && (
              <button onClick={() => handleDelete(b.id)}>Delete</button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}