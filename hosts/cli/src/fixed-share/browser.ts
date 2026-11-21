/** @aiPurpose Supply inert package-local filtering code for the independently exported HTML. */
/** @aiPurpose Filter already embedded text, resource cards and gaps without a network or source read. @aiUsage Included under an exact CSP hash; source content is never interpolated into this script. */
export const fixedShareBrowser = String.raw`
(() => {
  const search = document.querySelector('#search');
  const kind = document.querySelector('#kind');
  const gaps = document.querySelector('#gaps');
  const cards = [...document.querySelectorAll('.filter-item')];
  const filter = () => {
    const query = search.value.toLocaleLowerCase();
    let visible = 0;
    for (const card of cards) {
      const show = (!query || card.textContent.toLocaleLowerCase().includes(query)) &&
        (kind.value === 'all' || kind.value === card.dataset.kind) && (!gaps.checked || card.dataset.gap === 'true');
      card.hidden = !show;
      if (show) visible++;
    }
    document.querySelector('#matches').textContent = visible + ' of ' + cards.length + ' saved entries shown';
    document.querySelector('#empty').hidden = visible !== 0;
  };
  search.addEventListener('input', filter); kind.addEventListener('change', filter); gaps.addEventListener('change', filter);
  document.querySelector('#reset').addEventListener('click', () => {search.value = ''; kind.value = 'all'; gaps.checked = false; filter(); search.focus();});
  filter();
})();
`;
