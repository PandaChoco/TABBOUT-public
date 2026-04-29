function renderIcon(name) {
  const common = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
  switch (name) {
    case 'capture':
      return `<svg ${common}><rect x="3" y="5" width="18" height="14" rx="3"></rect><path d="M8 3v4"></path><path d="M16 3v4"></path><path d="M3 10h18"></path></svg>`;
    case 'plus':
      return `<svg ${common}><path d="M12 5v14"></path><path d="M5 12h14"></path></svg>`;
    case 'import':
      return `<svg ${common}><path d="M12 3v12"></path><path d="M8 11l4 4 4-4"></path><path d="M4 19h16"></path></svg>`;
    case 'more':
      return `<svg ${common}><circle cx="6" cy="12" r="1.8" fill="currentColor" stroke="none"></circle><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"></circle><circle cx="18" cy="12" r="1.8" fill="currentColor" stroke="none"></circle></svg>`;
    case 'open':
      return `<svg ${common}><path d="M14 5h5v5"></path><path d="M10 14L19 5"></path><path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"></path></svg>`;
    case 'tray':
      return `<svg ${common}><path d="M4 13h4l2 3h4l2-3h4"></path><path d="M5 5h14l2 8v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5l2-8z"></path></svg>`;
    case 'rename':
      return `<svg ${common}><path d="M4 20h4l10-10-4-4L4 16v4z"></path><path d="M12 6l4 4"></path></svg>`;
    case 'delete':
      return `<svg ${common}><path d="M4 7h16"></path><path d="M9 7V4h6v3"></path><path d="M7 7l1 13h8l1-13"></path></svg>`;
    case 'close':
      return `<svg ${common}><path d="M6 6l12 12"></path><path d="M18 6L6 18"></path></svg>`;
    case 'dedupe':
      return `<svg ${common}><rect x="5" y="7" width="10" height="10" rx="2"></rect><rect x="9" y="3" width="10" height="10" rx="2"></rect></svg>`;
    case 'chevron-down':
      return `<svg ${common}><path d="M6 9l6 6 6-6"></path></svg>`;
    case 'chevron-up':
      return `<svg ${common}><path d="M6 15l6-6 6 6"></path></svg>`;
    case 'stack':
      return `<svg ${common}><path d="M12 4l8 4-8 4-8-4 8-4z"></path><path d="M4 12l8 4 8-4"></path><path d="M4 16l8 4 8-4"></path></svg>`;
    default:
      return `<svg ${common}><circle cx="12" cy="12" r="8"></circle></svg>`;
  }
}

function renderIconSlot(name, className = '') {
  return `<span class="icon-slot${className ? ` ${className}` : ''}" aria-hidden="true">${renderIcon(name)}</span>`;
}

export {
  renderIcon,
  renderIconSlot,
};
