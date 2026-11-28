import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '../components/Editor';
import { getRangeSegments, getTextChange } from '../utils/editorUtils';

function Harness({ initial = '', typewriter = false }: { initial?: string; typewriter?: boolean }) {
  const [content, setContent] = useState(initial);
  return (
    <Editor
      content={content}
      onChange={setContent}
      onTyping={() => {}}
      focusMode={false}
      typewriterMode={typewriter}
      styleCheck={false}
    />
  );
}

describe('editor history', () => {
  it('preserves the initial state through the first typing burst and supports redo', () => {
    render(<Harness />);
    const textarea = screen.getByRole('textbox', { name: 'Editor' });
    fireEvent.change(textarea, { target: { value: 'a', selectionStart: 1 } });
    fireEvent.change(textarea, { target: { value: 'ab', selectionStart: 2 } });
    fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true });
    expect((textarea as HTMLTextAreaElement).value).toBe('');
    fireEvent.keyDown(textarea, { key: 'z', metaKey: true, shiftKey: true });
    expect((textarea as HTMLTextAreaElement).value).toBe('ab');
  });

  it('drops the redo branch after editing an undone document', () => {
    render(<Harness initial="original" />);
    const textarea = screen.getByRole('textbox', { name: 'Editor' });
    fireEvent.change(textarea, { target: { value: 'replacement', selectionStart: 11 } });
    fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true });
    fireEvent.change(textarea, { target: { value: 'new branch', selectionStart: 10 } });
    fireEvent.keyDown(textarea, { key: 'y', ctrlKey: true });
    expect((textarea as HTMLTextAreaElement).value).toBe('new branch');
  });

  it('lets Shift+Tab move focus out of the editor', () => {
    render(<Harness />);
    expect(fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Tab', shiftKey: true })).toBe(
      true,
    );
  });
});

describe('paste and text changes', () => {
  it('keeps a one-character paste separate from subsequent typing in undo history', () => {
    render(<Harness />);
    const textarea = screen.getByRole('textbox');
    fireEvent.paste(textarea, { clipboardData: { getData: () => 'a' } });
    fireEvent.change(textarea, { target: { value: 'a', selectionStart: 1 } });
    fireEvent.change(textarea, { target: { value: 'ab', selectionStart: 2 } });
    fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true });
    expect((textarea as HTMLTextAreaElement).value).toBe('a');
  });

  it('finds word deletions and repeated-text insertions', () => {
    expect(getTextChange('one two three', 'one three', 4)).toEqual({
      start: 4,
      deletedLength: 4,
      insertedLength: 0,
    });
    expect(getTextChange('aaaa', 'aaaaa', 1)).toEqual({
      start: 0,
      deletedLength: 0,
      insertedLength: 1,
    });
  });

  it('renders clipped and overlapping ranges without duplicating text', () => {
    expect(
      getRangeSegments('abcdef', 10, [
        { start: 9, end: 12 },
        { start: 11, end: 14 },
      ]),
    ).toEqual([
      { text: 'ab', inRange: true },
      { text: 'cd', inRange: true },
      { text: 'ef', inRange: false },
    ]);
  });

  it('keeps the backdrop text identical to the textarea across blank lines', () => {
    const { container } = render(<Harness initial={'a\n\nb\n'} />);
    expect(container.querySelector('[aria-hidden="true"].editor-layer')?.textContent).toBe(
      'a\n\nb\n\u200b',
    );
  });
});

describe('drawn caret', () => {
  it('shows a steady bar only while the editor has focus and no selection', () => {
    render(<Harness initial="Hello" />);
    const textarea = screen.getByRole('textbox', { name: 'Editor' }) as HTMLTextAreaElement;
    expect(screen.queryByTestId('caret')).toBeNull();
    textarea.focus();
    textarea.setSelectionRange(2, 2);
    fireEvent.select(textarea);
    expect(screen.getByTestId('caret')).toBeTruthy();
    textarea.setSelectionRange(0, 3);
    fireEvent.select(textarea);
    expect(screen.queryByTestId('caret')).toBeNull();
    textarea.setSelectionRange(3, 3);
    fireEvent.select(textarea);
    expect(screen.getByTestId('caret')).toBeTruthy();
    act(() => textarea.blur());
    expect(screen.queryByTestId('caret')).toBeNull();
  });
});

describe('typewriter mode', () => {
  // jsdom ne calcule pas la mise en page : on simule une page haute (400 px visibles) où chaque
  // caractère avant le curseur le descend de 100 px. Centrer le caractère n donne scrollTop = n*100 - 190.
  let spies: Array<{ mockRestore: () => void }> = [];
  const centeredOn = (index: number) => index * 100 - 190;
  beforeEach(() => {
    const proto = HTMLElement.prototype;
    spies = [
      vi.spyOn(proto, 'clientWidth', 'get').mockReturnValue(600),
      vi.spyOn(proto, 'clientHeight', 'get').mockReturnValue(400),
      vi.spyOn(proto, 'scrollHeight', 'get').mockReturnValue(50000),
      vi.spyOn(proto, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
        return (this.previousSibling?.textContent?.length ?? 0) * 100;
      }),
    ];
  });
  afterEach(() => spies.forEach((spy) => spy.mockRestore()));

  it('recenters the caret line after any edit, not only after Enter, and when enabled', () => {
    const view = render(<Harness initial="Hello" />);
    const textarea = screen.getByRole('textbox', { name: 'Editor' }) as HTMLTextAreaElement;
    textarea.setSelectionRange(5, 5);
    expect(textarea.scrollTop).toBe(0);

    view.rerender(<Harness initial="Hello" typewriter />);
    expect(textarea.scrollTop).toBe(centeredOn(5));

    fireEvent.change(textarea, { target: { value: 'Hello!', selectionStart: 6 } });
    expect(textarea.scrollTop).toBe(centeredOn(6));
  });

  it('centers on the current caret, not on an edit made while the mode was off', () => {
    const view = render(<Harness initial={'x'.repeat(40)} />);
    const textarea = screen.getByRole('textbox', { name: 'Editor' }) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'x'.repeat(41), selectionStart: 41 } });
    textarea.setSelectionRange(5, 5);

    view.rerender(<Harness initial={'x'.repeat(40)} typewriter />);
    expect(textarea.scrollTop).toBe(centeredOn(5));
  });

  it('recenters after undo and redo', () => {
    render(<Harness initial="" typewriter />);
    const textarea = screen.getByRole('textbox', { name: 'Editor' }) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'x'.repeat(30), selectionStart: 30 } });
    expect(textarea.scrollTop).toBe(centeredOn(30));

    textarea.scrollTop = 999;
    fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true });
    expect(textarea.value).toBe('');
    expect(textarea.scrollTop).toBe(0);

    textarea.scrollTop = 999;
    fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(textarea.value).toBe('x'.repeat(30));
    expect(textarea.scrollTop).toBe(centeredOn(30));
  });
});
