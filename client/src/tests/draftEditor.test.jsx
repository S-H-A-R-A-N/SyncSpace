import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Editor, EditorState, RichUtils } from 'draft-js';
import {
  CUSTOM_STYLE_MAP,
  applyExclusiveInlineStyle,
  blockStyleFn,
  createEditorStateFromRaw,
  getDocumentStats,
  serializeEditorStateToRaw,
  setBlockAlignment,
} from '../utils/draftUtils';
import { EditorToolbar } from '../components/EditorToolbar';

describe('Draft.js serialization and formatting utilities', () => {
  it('preserves headings, inline styles, colors, highlights, and alignment across convertToRaw/convertFromRaw', () => {
    const rawSample = {
      blocks: [
        {
          key: 'blk1',
          text: 'SyncSpace Rich Text',
          type: 'header-one',
          depth: 0,
          inlineStyleRanges: [
            { offset: 0, length: 9, style: 'BOLD' },
            { offset: 10, length: 4, style: 'COLOR_PRIMARY' },
            { offset: 15, length: 4, style: 'HIGHLIGHT_YELLOW' },
          ],
          entityRanges: [],
          data: { textAlign: 'center' },
        },
        {
          key: 'blk2',
          text: 'console.log("hello");',
          type: 'code-block',
          depth: 0,
          inlineStyleRanges: [],
          entityRanges: [],
          data: { textAlign: 'left' },
        },
      ],
      entityMap: {},
    };

    const editorState = createEditorStateFromRaw(rawSample);
    const serialized = serializeEditorStateToRaw(editorState);

    expect(serialized.blocks).toHaveLength(2);
    expect(serialized.blocks[0].type).toBe('header-one');
    expect(serialized.blocks[0].data.textAlign).toBe('center');
    expect(serialized.blocks[0].inlineStyleRanges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ style: 'BOLD' }),
        expect.objectContaining({ style: 'COLOR_PRIMARY' }),
        expect.objectContaining({ style: 'HIGHLIGHT_YELLOW' }),
      ])
    );
    expect(serialized.blocks[1].type).toBe('code-block');

    const stats = getDocumentStats(editorState);
    expect(stats.wordCount).toBe(4);
    expect(stats.blockCount).toBe(2);
  });

  it('applies exclusive text colors, highlights, and block alignment', () => {
    let state = createEditorStateFromRaw({
      blocks: [
        {
          key: 'a1',
          text: 'Paragraph text',
          type: 'unstyled',
          depth: 0,
          inlineStyleRanges: [],
          entityRanges: [],
          data: {},
        },
      ],
      entityMap: {},
    });

    state = setBlockAlignment(state, 'right');
    state = RichUtils.toggleBlockType(state, 'blockquote');
    state = applyExclusiveInlineStyle(state, 'COLOR_', 'COLOR_BLUE');

    const raw = serializeEditorStateToRaw(state);
    expect(raw.blocks[0].type).toBe('blockquote');
    expect(raw.blocks[0].data.textAlign).toBe('right');
  });
});

describe('Draft.js Editor and EditorToolbar rendering', () => {
  it('renders Draft.js Editor and formatting toolbar without errors', () => {
    const state = EditorState.createEmpty();
    render(
      <div>
        <EditorToolbar
          editorState={state}
          readOnly={false}
          onToggleInlineStyle={vi.fn()}
          onToggleBlockType={vi.fn()}
          onSetAlignment={vi.fn()}
          onSelectColor={vi.fn()}
          onSelectHighlight={vi.fn()}
          onUndo={vi.fn()}
          onRedo={vi.fn()}
        />
        <Editor
          editorState={state}
          onChange={vi.fn()}
          customStyleMap={CUSTOM_STYLE_MAP}
          blockStyleFn={blockStyleFn}
        />
      </div>
    );

    expect(screen.getByRole('toolbar', { name: /formatting toolbar/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /bold/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /heading 1/i })).toBeTruthy();
  });

  it('shows read-only banner for viewers', () => {
    const state = EditorState.createEmpty();
    render(<EditorToolbar editorState={state} readOnly />);
    expect(screen.getByText(/view-only mode/i)).toBeTruthy();
  });
});
