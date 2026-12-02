import {
  EditorState,
  Modifier,
  RichUtils,
  convertFromRaw,
  convertToRaw,
} from 'draft-js';

export const EMPTY_RAW_CONTENT = {
  blocks: [
    {
      key: 'init1',
      text: '',
      type: 'unstyled',
      depth: 0,
      inlineStyleRanges: [],
      entityRanges: [],
      data: {},
    },
  ],
  entityMap: {},
};

export const TEXT_COLOR_OPTIONS = [
  { id: 'COLOR_DEFAULT', label: 'Default', hex: '#202124' },
  { id: 'COLOR_PRIMARY', label: 'Indigo', hex: '#635BFF' },
  { id: 'COLOR_BLUE', label: 'Blue', hex: '#2563EB' },
  { id: 'COLOR_GREEN', label: 'Green', hex: '#16A34A' },
  { id: 'COLOR_AMBER', label: 'Amber', hex: '#D97706' },
  { id: 'COLOR_RED', label: 'Red', hex: '#DC2626' },
  { id: 'COLOR_PURPLE', label: 'Purple', hex: '#9333EA' },
  { id: 'COLOR_MUTED', label: 'Slate', hex: '#777B87' },
];

export const HIGHLIGHT_OPTIONS = [
  { id: 'HIGHLIGHT_NONE', label: 'None', hex: 'transparent' },
  { id: 'HIGHLIGHT_YELLOW', label: 'Yellow', hex: '#FEF08A' },
  { id: 'HIGHLIGHT_GREEN', label: 'Green', hex: '#BBF7D0' },
  { id: 'HIGHLIGHT_BLUE', label: 'Blue', hex: '#BFDBFE' },
  { id: 'HIGHLIGHT_PINK', label: 'Pink', hex: '#FBCFE8' },
  { id: 'HIGHLIGHT_PURPLE', label: 'Purple', hex: '#E9D5FF' },
];

export const CUSTOM_STYLE_MAP = {
  CODE: {
    fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
    fontSize: '0.88em',
    backgroundColor: '#F1F3F9',
    color: '#D92662',
    padding: '2px 5px',
    borderRadius: '4px',
  },
  STRIKETHROUGH: {
    textDecoration: 'line-through',
  },
  COLOR_DEFAULT: { color: '#202124' },
  COLOR_PRIMARY: { color: '#635BFF' },
  COLOR_BLUE: { color: '#2563EB' },
  COLOR_GREEN: { color: '#16A34A' },
  COLOR_AMBER: { color: '#D97706' },
  COLOR_RED: { color: '#DC2626' },
  COLOR_PURPLE: { color: '#9333EA' },
  COLOR_MUTED: { color: '#777B87' },
  HIGHLIGHT_YELLOW: { backgroundColor: '#FEF08A', padding: '1px 2px', borderRadius: '3px' },
  HIGHLIGHT_GREEN: { backgroundColor: '#BBF7D0', padding: '1px 2px', borderRadius: '3px' },
  HIGHLIGHT_BLUE: { backgroundColor: '#BFDBFE', padding: '1px 2px', borderRadius: '3px' },
  HIGHLIGHT_PINK: { backgroundColor: '#FBCFE8', padding: '1px 2px', borderRadius: '3px' },
  HIGHLIGHT_PURPLE: { backgroundColor: '#E9D5FF', padding: '1px 2px', borderRadius: '3px' },
};

export function createEditorStateFromRaw(rawContent) {
  try {
    if (
      rawContent &&
      typeof rawContent === 'object' &&
      Array.isArray(rawContent.blocks) &&
      rawContent.blocks.length > 0
    ) {
      const normalized = {
        blocks: rawContent.blocks.map((b, idx) => ({
          key: b.key || `b_${idx}`,
          text: typeof b.text === 'string' ? b.text : '',
          type: b.type || 'unstyled',
          depth: typeof b.depth === 'number' ? b.depth : 0,
          inlineStyleRanges: Array.isArray(b.inlineStyleRanges) ? b.inlineStyleRanges : [],
          entityRanges: Array.isArray(b.entityRanges) ? b.entityRanges : [],
          data: b.data && typeof b.data === 'object' ? b.data : {},
        })),
        entityMap: rawContent.entityMap && typeof rawContent.entityMap === 'object'
          ? rawContent.entityMap
          : {},
      };
      const contentState = convertFromRaw(normalized);
      return EditorState.createWithContent(contentState);
    }
  } catch (err) {
    console.warn('[SyncSpace] Falling back to empty EditorState:', err);
  }
  return EditorState.createEmpty();
}

export function serializeEditorStateToRaw(editorState) {
  if (!editorState) return EMPTY_RAW_CONTENT;
  const contentState = editorState.getCurrentContent();
  return convertToRaw(contentState);
}

export function getDocumentStats(editorState) {
  if (!editorState) {
    return { wordCount: 0, characterCount: 0, blockCount: 1 };
  }
  const content = editorState.getCurrentContent();
  const plainText = content.getPlainText('\n');
  const trimmed = plainText.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const characterCount = plainText.replace(/\n/g, '').length;
  const blockCount = content.getBlockMap().size;
  return { wordCount, characterCount, blockCount };
}

export function extractPlainTextPreview(rawContent, maxLength = 120) {
  if (!rawContent || !Array.isArray(rawContent.blocks)) return '';
  const text = rawContent.blocks
    .map((b) => (b.text || '').trim())
    .filter(Boolean)
    .join(' ');
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).trim()}...`;
}

/**
 * Applies an exclusive inline style from a group (e.g. COLOR_* or HIGHLIGHT_*)
 * so previous styles in the same group are cleanly removed before applying the new one.
 */
export function applyExclusiveInlineStyle(editorState, prefix, nextStyle) {
  const selection = editorState.getSelection();
  const allStylesInGroup = Object.keys(CUSTOM_STYLE_MAP).filter((k) =>
    k.startsWith(prefix)
  );

  let nextContent = editorState.getCurrentContent();
  for (const styleKey of allStylesInGroup) {
    nextContent = Modifier.removeInlineStyle(nextContent, selection, styleKey);
  }

  let nextState = EditorState.push(editorState, nextContent, 'change-inline-style');

  if (nextStyle && nextStyle !== 'HIGHLIGHT_NONE' && nextStyle !== 'COLOR_DEFAULT') {
    if (selection.isCollapsed()) {
      let override = nextState.getCurrentInlineStyle();
      for (const styleKey of allStylesInGroup) {
        override = override.remove(styleKey);
      }
      override = override.add(nextStyle);
      nextState = EditorState.setInlineStyleOverride(nextState, override);
    } else {
      nextState = RichUtils.toggleInlineStyle(nextState, nextStyle);
    }
  } else if (selection.isCollapsed()) {
    let override = nextState.getCurrentInlineStyle();
    for (const styleKey of allStylesInGroup) {
      override = override.remove(styleKey);
    }
    nextState = EditorState.setInlineStyleOverride(nextState, override);
  }

  return nextState;
}

export function setBlockAlignment(editorState, alignment) {
  const selection = editorState.getSelection();
  const content = editorState.getCurrentContent();
  const nextContent = Modifier.mergeBlockData(content, selection, {
    textAlign: alignment,
  });
  return EditorState.push(editorState, nextContent, 'change-block-data');
}

export function getActiveBlockAlignment(editorState) {
  if (!editorState) return 'left';
  const selection = editorState.getSelection();
  const block = editorState
    .getCurrentContent()
    .getBlockForKey(selection.getStartKey());
  return block?.getData()?.get('textAlign') || 'left';
}

export function getActiveBlockType(editorState) {
  if (!editorState) return 'unstyled';
  const selection = editorState.getSelection();
  const block = editorState
    .getCurrentContent()
    .getBlockForKey(selection.getStartKey());
  return block ? block.getType() : 'unstyled';
}

export function blockStyleFn(contentBlock) {
  const type = contentBlock.getType();
  const align = contentBlock.getData()?.get('textAlign') || 'left';
  const classes = [`sync-align-${align}`];

  if (type === 'blockquote') classes.push('sync-editor-blockquote');
  if (type === 'code-block') classes.push('sync-editor-codeblock');
  if (type === 'header-one') classes.push('sync-editor-h1');
  if (type === 'header-two') classes.push('sync-editor-h2');
  if (type === 'header-three') classes.push('sync-editor-h3');

  return classes.join(' ');
}
