/**
 * Minimal typing for the ELK bundle, wired in through tsconfig `paths` (types only; Vite ignores
 * tsconfig paths, so runtime still resolves the real package). The package's own .d.ts fails under
 * TypeScript 6 ("Type 'number' cannot be used to index type T['children']" in elk-api.d.ts) and we
 * keep skipLibCheck off for everything else.
 */
export interface ElkExtendedEdge {
  id: string;
  sources: string[];
  targets: string[];
}
export interface ElkNode {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  children?: ElkNode[];
  edges?: ElkExtendedEdge[];
  layoutOptions?: Record<string, string>;
}
export default class ELK {
  constructor();
  layout(graph: ElkNode): Promise<ElkNode>;
}
