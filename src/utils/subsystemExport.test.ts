import assert from 'node:assert/strict';
import { cellExportText } from './subsystemExport';

// Mô phỏng tối thiểu phần cây DOM mà hàm dùng (Node không có DOM).
class FakeNode {
  parent: FakeNode | null = null;
  constructor(public text = '', public skip = false, public children: FakeNode[] = []) {
    children.forEach((c) => { c.parent = this; });
  }
  get textContent(): string { return this.text + this.children.map((c) => c.textContent).join(''); }
  cloneNode(): FakeNode { return new FakeNode(this.text, this.skip, this.children.map((c) => c.cloneNode())); }
  querySelectorAll(selector: string): FakeNode[] {
    assert.equal(selector, '[data-export-skip]');
    const out: FakeNode[] = [];
    const walk = (n: FakeNode) => n.children.forEach((c) => { if (c.skip) out.push(c); walk(c); });
    walk(this);
    return out;
  }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
}

const cell = new FakeNode('Nguyễn Văn A', false, [new FakeNode('MIG', true)]);
assert.equal(cell.textContent, 'Nguyễn Văn AMIG', 'đây là lỗi cũ');
assert.equal(cellExportText(cell as unknown as Element), 'Nguyễn Văn A');
assert.equal(cell.textContent, 'Nguyễn Văn AMIG', 'không làm hỏng giao diện đang hiển thị');
assert.equal(cellExportText(new FakeNode('  Trần   Thị B ') as unknown as Element), 'Trần Thị B');
console.log('subsystemExport.test OK');
