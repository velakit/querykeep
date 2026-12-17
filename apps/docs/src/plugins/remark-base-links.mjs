// Prefix root-relative Markdown links with the site base, so content can write
// `/concepts/admission/` and work both locally and under `/querykeep/` on GitHub Pages.
export function remarkBaseLinks({ base }) {
  const prefix = base.replace(/\/$/, '');

  return (tree) => {
    const visit = (node) => {
      if (
        (node.type === 'link' || node.type === 'definition') &&
        typeof node.url === 'string' &&
        node.url.startsWith('/') &&
        !node.url.startsWith('//') &&
        !node.url.startsWith(`${prefix}/`)
      ) {
        node.url = `${prefix}${node.url}`;
      }

      node.children?.forEach(visit);
    };

    visit(tree);
  };
}
