function longestCommonBlock(left, right) {
  let length = 0;
  let leftStart = 0;
  let rightStart = 0;

  for (let leftIndex = 0; leftIndex < left.length; leftIndex += 1) {
    for (let rightIndex = 0; rightIndex < right.length; rightIndex += 1) {
      let candidateLength = 0;
      while (
        leftIndex + candidateLength < left.length
        && rightIndex + candidateLength < right.length
        && left[leftIndex + candidateLength] === right[rightIndex + candidateLength]
      ) {
        candidateLength += 1;
      }
      if (candidateLength > length) {
        length = candidateLength;
        leftStart = leftIndex;
        rightStart = rightIndex;
      }
    }
  }

  return { length, leftStart, rightStart };
}

function similarTextCount(first, second) {
  const pending = [[Array.from(first), Array.from(second)]];
  let count = 0;

  while (pending.length > 0) {
    const [left, right] = pending.pop();
    const block = longestCommonBlock(left, right);
    if (block.length === 0) continue;

    count += block.length;
    const leftRemainder = left.slice(0, block.leftStart);
    const rightRemainder = right.slice(0, block.rightStart);
    if (leftRemainder.length && rightRemainder.length) {
      pending.push([leftRemainder, rightRemainder]);
    }

    const leftTail = left.slice(block.leftStart + block.length);
    const rightTail = right.slice(block.rightStart + block.length);
    if (leftTail.length && rightTail.length) pending.push([leftTail, rightTail]);
  }

  return count;
}

function similarTextScore(first, second) {
  const left = String(first).trim().toLowerCase();
  const right = String(second).trim().toLowerCase();
  if (left === '' || right === '') return 0;
  if (left === right) return 100;
  return similarTextCount(left, right) * 200 / (Array.from(left).length + Array.from(right).length);
}

function parseDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getTime();
}

function roundHalfAwayFromZero(value, precision) {
  const factor = 10 ** precision;
  const scaled = value * factor;
  return Math.sign(scaled) * Math.floor(Math.abs(scaled) + 0.5 + Number.EPSILON) / factor;
}

function calculateMatchScore(lost, found) {
  const name = similarTextScore(lost.item_name, found.item_name);
  const category = String(lost.category).trim().toLowerCase()
    === String(found.category).trim().toLowerCase() ? 100 : 0;
  const description = similarTextScore(lost.description, found.description);
  const location = similarTextScore(lost.location, found.location);
  const days = Math.abs((parseDate(lost.item_date) - parseDate(found.item_date)) / 86400000);
  const date = days <= 7 ? 100 - days * 10 : 0;

  return roundHalfAwayFromZero(category * 0.25 + name * 0.25 + description * 0.25 + location * 0.15 + date * 0.10, 2);
}

module.exports = { calculateMatchScore, similarTextScore };
