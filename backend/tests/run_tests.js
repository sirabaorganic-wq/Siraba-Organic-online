const fs = require('fs');
const path = require('path');

let passed = 0;
let failed = 0;

global.describe = function(name, fn) {
  console.log('\nSUITE: ' + name);
  fn();
};

global.it = function(name, fn) {
  try {
    fn();
    console.log('  [PASS] ' + name);
    passed++;
  } catch (err) {
    console.error('  [FAIL] ' + name + ' -> ' + err.message);
    failed++;
  }
};

require('./gst_inclusive_architecture.test.js');

console.log('\n=======================================');
console.log(`FINAL RESULT: ${passed} PASSED, ${failed} FAILED`);
console.log('=======================================\n');

if (failed > 0) process.exit(1);
