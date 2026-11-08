/* Twins: for each lecture where Babbar solves a problem on screen, a similar problem to solve on your own right after.
   Watch the example, then solve a different problem that uses the same idea (example-problem pairs work best for
   someone new to a topic: van Gog, Kester & Paas, 2011). The problem Babbar solved counts as learned from the lecture
   and comes back a few days later as a re-solve from memory.
   Key: a problem the lecture solves. Value: the twin. A twin is either new (src=twin in tools/build-problems.js) or an
   existing problem from the same unit, which then moves to right after the lecture. */
(function () {
  const D = (window.DQ_DATA = window.DQ_DATA || {});
  D.twins = {
    // Recursion
    'climbing-stairs-rec': 'min-cost-climbing-stairs',
    'binary-search-rec': 'guess-number-higher-or-lower',
    'count-inversions': 'reverse-pairs',
    'count-subsequences-with-sum-k': 'sum-of-all-subset-xor-totals',
    'subsets-ii': 'letter-case-permutation',
    'combination-sum': 'combinations',
    'permutations': 'beautiful-arrangement',
    'letter-combinations-of-a-phone-number': 'generate-parentheses',
    'n-queens': 'm-coloring-problem',
    'sudoku-solver': 'word-search',
    // Linked lists
    'reverse-linked-list': 'reverse-linked-list-ii',
    'middle-of-the-linked-list': 'delete-the-middle-node-of-a-linked-list',
    'palindrome-linked-list': 'reorder-list',
    'linked-list-cycle': 'happy-number',
    'linked-list-cycle-ii': 'find-the-duplicate-number',
    'kth-node-from-end': 'remove-nth-node-from-end-of-list',
    'odd-even-linked-list': 'swap-nodes-in-pairs',
    'add-two-numbers': 'add-two-numbers-ii',
    'intersection-of-two-linked-lists': 'merge-in-between-linked-lists',
    'rotate-list': 'swapping-nodes-in-a-linked-list',
    'partition-list': 'remove-duplicates-from-sorted-list-ii',
    'reverse-nodes-in-k-group': 'reverse-nodes-in-even-length-groups',
    'copy-list-with-random-pointer': 'remove-zero-sum-consecutive-nodes-from-linked-list',
    // Stacks
    'valid-parentheses': 'minimum-remove-to-make-valid-parentheses',
    'decode-string': 'reverse-substrings-between-each-pair-of-parentheses',
    'next-greater-element-i': 'daily-temperatures',
    'online-stock-span': 'final-prices-with-a-special-discount-in-a-shop',
    'remove-k-digits': 'remove-duplicate-letters',
    'asteroid-collision': 'make-the-string-great',
    'largest-rectangle-in-histogram': 'sum-of-subarray-minimums',
  };
})();
