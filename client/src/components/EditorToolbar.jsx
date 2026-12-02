import React, { useState } from 'react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  FileCode2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Undo2,
  Redo2,
  Highlighter,
  Palette,
  Pilcrow,
} from 'lucide-react';
import {
  HIGHLIGHT_OPTIONS,
  TEXT_COLOR_OPTIONS,
  getActiveBlockAlignment,
  getActiveBlockType,
} from '../utils/draftUtils';

export function EditorToolbar({
  editorState,
  readOnly = false,
  onToggleInlineStyle,
  onToggleBlockType,
  onSetAlignment,
  onSelectColor,
  onSelectHighlight,
  onUndo,
  onRedo,
}) {
  const [openMenu, setOpenMenu] = useState(null); // 'color' | 'highlight' | null

  if (readOnly) {
    return (
      <div className="editor-toolbar editor-toolbar-readonly">
        <span className="readonly-banner-text">
          View-only mode — You do not have permission to edit this document.
        </span>
      </div>
    );
  }

  const currentInlineStyle = editorState.getCurrentInlineStyle();
  const activeBlockType = getActiveBlockType(editorState);
  const activeAlignment = getActiveBlockAlignment(editorState);
  const canUndo = editorState.getUndoStack().size > 0;
  const canRedo = editorState.getRedoStack().size > 0;

  // Prevent toolbar click from stealing Draft.js editor focus/selection
  const preventFocusLoss = (e) => {
    e.preventDefault();
  };

  const inlineButtons = [
    { style: 'BOLD', label: 'Bold (Ctrl+B)', icon: Bold },
    { style: 'ITALIC', label: 'Italic (Ctrl+I)', icon: Italic },
    { style: 'UNDERLINE', label: 'Underline (Ctrl+U)', icon: Underline },
    { style: 'STRIKETHROUGH', label: 'Strikethrough', icon: Strikethrough },
    { style: 'CODE', label: 'Inline Code', icon: Code },
  ];

  const blockButtons = [
    { type: 'unstyled', label: 'Paragraph', icon: Pilcrow },
    { type: 'header-one', label: 'Heading 1', icon: Heading1 },
    { type: 'header-two', label: 'Heading 2', icon: Heading2 },
    { type: 'header-three', label: 'Heading 3', icon: Heading3 },
    { type: 'unordered-list-item', label: 'Bullet List', icon: List },
    { type: 'ordered-list-item', label: 'Numbered List', icon: ListOrdered },
    { type: 'blockquote', label: 'Blockquote', icon: Quote },
    { type: 'code-block', label: 'Code Block', icon: FileCode2 },
  ];

  const alignButtons = [
    { align: 'left', label: 'Align Left', icon: AlignLeft },
    { align: 'center', label: 'Align Center', icon: AlignCenter },
    { align: 'right', label: 'Align Right', icon: AlignRight },
    { align: 'justify', label: 'Justify', icon: AlignJustify },
  ];

  return (
    <div className="editor-toolbar" role="toolbar" aria-label="Formatting toolbar">
      {/* Undo / Redo */}
      <div className="toolbar-group">
        <button
          type="button"
          className="toolbar-btn"
          onMouseDown={(e) => {
            preventFocusLoss(e);
            onUndo?.();
          }}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <Undo2 size={16} />
        </button>
        <button
          type="button"
          className="toolbar-btn"
          onMouseDown={(e) => {
            preventFocusLoss(e);
            onRedo?.();
          }}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
        >
          <Redo2 size={16} />
        </button>
      </div>

      <span className="toolbar-divider" />

      {/* Block types */}
      <div className="toolbar-group">
        {blockButtons.map((btn) => {
          const Icon = btn.icon;
          const active = activeBlockType === btn.type;
          return (
            <button
              key={btn.type}
              type="button"
              className={`toolbar-btn ${active ? 'is-active' : ''}`}
              onMouseDown={(e) => {
                preventFocusLoss(e);
                onToggleBlockType?.(btn.type);
              }}
              title={btn.label}
              aria-label={btn.label}
              aria-pressed={active}
            >
              <Icon size={16} />
            </button>
          );
        })}
      </div>

      <span className="toolbar-divider" />

      {/* Inline styles */}
      <div className="toolbar-group">
        {inlineButtons.map((btn) => {
          const Icon = btn.icon;
          const active = currentInlineStyle.has(btn.style);
          return (
            <button
              key={btn.style}
              type="button"
              className={`toolbar-btn ${active ? 'is-active' : ''}`}
              onMouseDown={(e) => {
                preventFocusLoss(e);
                onToggleInlineStyle?.(btn.style);
              }}
              title={btn.label}
              aria-label={btn.label}
              aria-pressed={active}
            >
              <Icon size={16} />
            </button>
          );
        })}
      </div>

      <span className="toolbar-divider" />

      {/* Text color & highlight */}
      <div className="toolbar-group">
        <div className="toolbar-popover-wrap">
          <button
            type="button"
            className={`toolbar-btn ${openMenu === 'color' ? 'is-active' : ''}`}
            onMouseDown={(e) => {
              preventFocusLoss(e);
              setOpenMenu((m) => (m === 'color' ? null : 'color'));
            }}
            title="Text Color"
            aria-label="Text Color"
          >
            <Palette size={16} />
          </button>
          {openMenu === 'color' && (
            <div className="toolbar-popover" onMouseDown={preventFocusLoss}>
              <div className="popover-label">Text color</div>
              <div className="swatch-grid">
                {TEXT_COLOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`swatch-btn ${
                      currentInlineStyle.has(opt.id) ? 'is-selected' : ''
                    }`}
                    style={{ backgroundColor: opt.hex }}
                    title={opt.label}
                    onMouseDown={(e) => {
                      preventFocusLoss(e);
                      onSelectColor?.(opt.id);
                      setOpenMenu(null);
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="toolbar-popover-wrap">
          <button
            type="button"
            className={`toolbar-btn ${openMenu === 'highlight' ? 'is-active' : ''}`}
            onMouseDown={(e) => {
              preventFocusLoss(e);
              setOpenMenu((m) => (m === 'highlight' ? null : 'highlight'));
            }}
            title="Highlight Color"
            aria-label="Highlight Color"
          >
            <Highlighter size={16} />
          </button>
          {openMenu === 'highlight' && (
            <div className="toolbar-popover" onMouseDown={preventFocusLoss}>
              <div className="popover-label">Highlight</div>
              <div className="swatch-grid">
                {HIGHLIGHT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`swatch-btn ${
                      opt.id === 'HIGHLIGHT_NONE' ? 'swatch-clear' : ''
                    } ${currentInlineStyle.has(opt.id) ? 'is-selected' : ''}`}
                    style={{
                      backgroundColor:
                        opt.id === 'HIGHLIGHT_NONE' ? '#FFFFFF' : opt.hex,
                    }}
                    title={opt.label}
                    onMouseDown={(e) => {
                      preventFocusLoss(e);
                      onSelectHighlight?.(opt.id);
                      setOpenMenu(null);
                    }}
                  >
                    {opt.id === 'HIGHLIGHT_NONE' ? '×' : ''}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <span className="toolbar-divider" />

      {/* Alignment */}
      <div className="toolbar-group">
        {alignButtons.map((btn) => {
          const Icon = btn.icon;
          const active = activeAlignment === btn.align;
          return (
            <button
              key={btn.align}
              type="button"
              className={`toolbar-btn ${active ? 'is-active' : ''}`}
              onMouseDown={(e) => {
                preventFocusLoss(e);
                onSetAlignment?.(btn.align);
              }}
              title={btn.label}
              aria-label={btn.label}
              aria-pressed={active}
            >
              <Icon size={16} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
