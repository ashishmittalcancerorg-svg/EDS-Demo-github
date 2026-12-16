export default function decorate(block) {
  const releasePath = block.querySelector('[data-aue-prop="fragmentPath"]')?.textContent.trim()
    || block.textContent.trim();
  block.dataset.releasePath = releasePath;
}
