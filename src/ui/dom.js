// h('div.card.on', child, '글자', ...) 형태로 요소를 만든다.
export function h(selector, ...children) {
  const [tag, ...classes] = selector.split('.');
  const node = document.createElement(tag || 'div');
  node.className = classes.join(' ');
  node.append(...children.flat(Infinity).filter((child) => child != null && child !== false));
  return node;
}
