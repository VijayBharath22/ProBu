import type { JSX as ReactJSX } from "react";

// dnd-kit core 6.3.1 still refers to the pre-React 19 global JSX element type.
declare global {
  namespace JSX {
    type Element = ReactJSX.Element;
    type IntrinsicElements = ReactJSX.IntrinsicElements;
  }
}
