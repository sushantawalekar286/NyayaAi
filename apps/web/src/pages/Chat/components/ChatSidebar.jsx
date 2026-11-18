import React, { useState } from 'react';
import {
  MessageSquare,
  Plus,
  Search,
  Pin,
  Trash2,
  Edit2,
  FolderGit2,
  Scale,
  MoreVertical,
  X,
  Check,
} from 'lucide-react';
import Button from '../../../components/common/Button';
import Badge from '../../../components/common/Badge';
import Modal from '../../../components/common/Modal';

const CATEGORIES = [
  'All',
  'General',
  'Criminal BNS',
  'Constitutional',
  'Commercial',
  'Civil Procedure',
  'Drafting',
];

export default function ChatSidebar({
  conversations = [],
  activeConvId,
  onSelectConversation,
  onNewConversation,
  onRenameConversation,
  onDeleteConversation,
  onTogglePin,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  isOpen,
  onClose,
}) {
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameTitle, setRenameTitle] = useState('');

  const filtered = conversations.filter((c) => {
    const matchesSearch =
      !searchQuery.trim() ||
      c.title?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCat =
      !selectedCategory ||
      selectedCategory === 'All' ||
      c.category === selectedCategory;
    return matchesSearch && matchesCat;
  });

  const handleOpenRename = (c, e) => {
    e.stopPropagation();
    setRenameTarget(c);
    setRenameTitle(c.title || '');
  };

  const handleSaveRename = (e) => {
    if (e) e.preventDefault();
    if (!renameTitle.trim() || !renameTarget) return;
    onRenameConversation(renameTarget.id || renameTarget._id, renameTitle.trim());
    setRenameTarget(null);
  };

  const handleOpenDelete = (c, e) => {
    e.stopPropagation();
    setDeleteTarget(c);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    onDeleteConversation(deleteTarget.id || deleteTarget._id);
    setDeleteTarget(null);
  };

  return (
    <>
      <div
        className={`w-72 sm:w-80 border-r border-slate-200 bg-white flex flex-col h-full shrink-0 transition-transform ${
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Header / New Chat */}
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-[#14243A] text-sm flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#315E91]" />
              <span>Legal Inquiries</span>
            </h3>

            <Button
              variant="primary"
              size="xs"
              onClick={onNewConversation}
              className="flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Query</span>
            </Button>
          </div>

          {/* Search Box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search conversations..."
              className="w-full text-xs rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#315E91] focus:bg-white"
            />
          </div>

          {/* Category Filter Pills */}
          <div className="flex gap-1 overflow-x-auto pb-1 text-[11px] scrollbar-none">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`px-2 py-0.5 rounded-full whitespace-nowrap font-medium transition-colors cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[#14243A] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No conversations found.
            </div>
          ) : (
            filtered.map((c) => {
              const cId = c.id || c._id;
              const isActive = cId === activeConvId;

              return (
                <div
                  key={cId}
                  onClick={() => onSelectConversation(cId)}
                  className={`group relative p-2.5 rounded-xl text-xs cursor-pointer transition-all flex flex-col gap-1 border ${
                    isActive
                      ? 'bg-blue-50/70 border-blue-200 text-[#14243A] font-semibold'
                      : 'border-transparent hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="line-clamp-1 flex-1 leading-snug">
                      {c.title || 'Untitled Legal Query'}
                    </span>

                    {/* Quick Action Icons */}
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {onTogglePin && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTogglePin(cId, !c.isPinned);
                          }}
                          className={`p-1 rounded hover:bg-slate-200 text-slate-400 ${
                            c.isPinned ? 'text-amber-500 opacity-100' : ''
                          }`}
                          title={c.isPinned ? 'Unpin' : 'Pin conversation'}
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => handleOpenRename(c, e)}
                        className="p-1 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700"
                        title="Rename"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handleOpenDelete(c, e)}
                        className="p-1 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600"
                        title="Delete"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-normal">
                    <div className="flex items-center gap-1.5">
                      <span>{c.category || 'General'}</span>
                      {c.caseId && (
                        <span className="flex items-center gap-0.5 text-[#315E91] font-medium">
                          <FolderGit2 className="w-2.5 h-2.5" />
                          <span>Case Linked</span>
                        </span>
                      )}
                    </div>
                    <span>
                      {c.lastMessageAt || c.createdAt
                        ? new Date(c.lastMessageAt || c.createdAt).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                          })
                        : ''}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Rename Modal */}
      {renameTarget && (
        <Modal
          isOpen={Boolean(renameTarget)}
          onClose={() => setRenameTarget(null)}
          title="Rename Legal Inquiry"
          subtitle="Assign an informative title for this conversation thread"
        >
          <form onSubmit={handleSaveRename} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                Conversation Title
              </label>
              <input
                type="text"
                value={renameTitle}
                onChange={(e) => setRenameTitle(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-300 p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
                required
                autoFocus
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setRenameTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Save Title
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <Modal
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          title="Delete Conversation Thread"
          subtitle="Are you sure you want to permanently delete this legal inquiry and all messages?"
        >
          <div className="space-y-4 text-xs">
            <p className="text-slate-600 leading-relaxed">
              This action cannot be undone. All verified citations and statutory analyses in this thread will be permanently removed.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={handleConfirmDelete}
              >
                Delete Permanently
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
