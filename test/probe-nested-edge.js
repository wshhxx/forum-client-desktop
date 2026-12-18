(async function () {
  const r = (floor, replyTo) => ({ floor, author: 'u' + floor, time: '10:00', content: '<p>' + floor + '</p>', replyTo });
  const list = [
    r('2', ''),
    r('3', '2'),
    r('4', '3'),
    r('5', '4'),
    r('6', '7'),
    r('7', '6'),   // 互指
    r('8', '99'),  // 父不在本页
    r('9', '9')    // 自指
  ];
  const { roots, children } = window.buildReplyTree(list);
  const shape = (n) => (children.get(n) || []).map((k) => shape(k));
  return {
    roots: roots.map((n) => n.floor),
    tree: roots.map((n) => ({ floor: n.floor, kids: shape(n) })),
    total: list.length,
    // 环断开后每个节点仍然只出现一次
    visited: (() => {
      const seen = [];
      const walk = (n) => { seen.push(n.floor); (children.get(n) || []).forEach(walk); };
      roots.forEach(walk);
      return seen;
    })()
  };
})();
