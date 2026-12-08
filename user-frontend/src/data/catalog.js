export const catalogCategories = [
  { id: 'catalog-fiction', name: 'Fiction' },
  { id: 'catalog-nonfiction', name: 'Nonfiction' },
  { id: 'catalog-poetry', name: 'Poetry' },
  { id: 'catalog-academic', name: 'Academic' },
  { id: 'catalog-children', name: 'Children' },
];

export const catalogBooks = [
  {
    id: 'catalog-paper-season',
    title: 'The Paper Season',
    subtitle: 'A novel',
    authorName: 'Leela Narayan',
    categoryId: 'catalog-fiction',
    categoryName: 'Fiction',
    isbn: '9780000000001',
    description: 'A debut novel set inside a publishing house.',
    language: 'English',
    pricePaise: 49900,
    stock: 40,
    status: 'published',
  },
  {
    id: 'catalog-ledger-of-leaves',
    title: 'Ledger of Leaves',
    subtitle: 'Essays on making books',
    authorName: 'Arun Deshpande',
    categoryId: 'catalog-nonfiction',
    categoryName: 'Nonfiction',
    isbn: '9780000000002',
    description: 'Essays on editing, printing, and the work of keeping a backlist.',
    language: 'English',
    pricePaise: 65000,
    stock: 28,
    status: 'published',
  },
  {
    id: 'catalog-pressroom-psalms',
    title: 'Pressroom Psalms',
    subtitle: 'Poems',
    authorName: 'Meera Iyer',
    categoryId: 'catalog-poetry',
    categoryName: 'Poetry',
    isbn: '9780000000003',
    description: 'Short poems written from a night shift in a print room.',
    language: 'English',
    pricePaise: 29900,
    stock: 36,
    status: 'published',
  },
  {
    id: 'catalog-history-of-type',
    title: 'A Short History of Type',
    subtitle: 'A field guide',
    authorName: 'Kabir Menon',
    categoryId: 'catalog-academic',
    categoryName: 'Academic',
    isbn: '9780000000004',
    description: 'A concise guide to type, paper, and the marks books carry.',
    language: 'English',
    pricePaise: 79900,
    stock: 18,
    status: 'published',
  },
  {
    id: 'catalog-harbor-school',
    title: 'The Harbor School',
    subtitle: 'A story for young readers',
    authorName: 'Nila Joseph',
    categoryId: 'catalog-children',
    categoryName: 'Children',
    isbn: '9780000000005',
    description: 'A school by the water learns how a book is made.',
    language: 'English',
    pricePaise: 34900,
    stock: 52,
    status: 'published',
  },
];

export function offlineCatalog(query = '', categoryId = '') {
  const q = query.trim().toLowerCase();
  return catalogBooks.filter((book) => {
    const matchesQuery = !q || `${book.title} ${book.authorName} ${book.isbn}`.toLowerCase().includes(q);
    const matchesCategory = !categoryId || book.categoryId === categoryId || !catalogCategories.some((category) => category.id === categoryId);
    return matchesQuery && matchesCategory;
  });
}
