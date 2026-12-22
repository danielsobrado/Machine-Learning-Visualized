var e={"matrix-multiplication":{path:[{ask:"What is one entry of the product A × B?",pick:"A row of A times a column of B",not:[["A column of A times a row of B, added up","It is the other way round."],["The two entries at the same place, multiplied","That is the element-wise product."]],why:"Multiply the pairs and add them up."},{ask:"A has the rows [1, 2] and [{a}, 4]. B has the columns [{b}, 1] and [0, 3]. What is the entry in row 2, column 1 of A × B?",with:{a:[3,5],b:[2,-1,6]},answer:"a * b + 4",traps:{12:"That is row 2, column 2.","b + 2":"That is row 1, column 1."},steps:["Row 2 of A: [{a}, 4]. Column 1 of B: [{b}, 1].","{a} × {b} = {= a*b} and 4 × 1 = 4.","Sum: {= a*b+4}."]},{ask:"A is {m} × {n} and B is {n} × {p}. How many single multiplications does the product need?",with:{m:[2,10],n:[3,20],p:[4,5]},answer:"m * n * p",traps:{"m * p":"That is the number of entries. Each one needs several multiplications."},steps:["Entries: {m} × {p} = {= m*p}.","Multiplications per entry: {n}.","{= m*n*p}."]},{ask:"Your code computes B × A instead of A × B. Both are square, so nothing crashes. What do you see?",pick:"Different numbers, most of the time",not:[["The same numbers","The order of matrices matters."],["The same numbers, but transposed","That would be Bᵀ × Aᵀ."]],why:"Test with a small example worked out by hand."},{ask:"A is 1000 × 1000, B is 1000 × 1000 and v is a column. How do you compute A × B × v quickly?",pick:"B × v first",not:[["A × B first, as it is written","That needs a billion multiplications. The other way needs two million."],["The order makes no difference","The result is the same, the work is not."]],why:"A matrix times a vector is far cheaper than a matrix times a matrix."}],build:{title:"Multiply a chain the cheap way",task:"Return { product, cost } for A × B × C. Choose (A×B)×C or A×(B×C), whichever needs fewer multiplications, and prefer the first if they are equal. cost is the number of multiplications.",fn:"multiplyChain(A, B, C)",example:[[[[1,2]],[[1,0],[0,1]],[[3],[4]]],{product:[[11]],cost:6}],more:[[[[1],[2]],[[3,4]],[[1,0,2],[0,1,1]]],[[[1,2],[3,4]],[[1,1],[0,1]],[[2],[1]]]],hints:["A product of m × n and n × p costs m·n·p.","Work out both costs from the shapes before you multiply.","Write matmul as a helper."],solution:`const matmul = (X, Y) => X.map((row) => Y[0].map((_, j) => row.reduce((sum, value, k) => sum + value * Y[k][j], 0)));
const [m, n, p, q] = [A.length, B.length, C.length, C[0].length];
const left = m * n * p + m * p * q;
const right = n * p * q + m * n * q;
return left <= right
  ? { product: matmul(matmul(A, B), C), cost: left }
  : { product: matmul(A, matmul(B, C)), cost: right };
`},drills:{warmups:{"matrix-shape-read":{task:"Return the size of the matrix A as [rows, columns]. A is a list of rows. The number of rows is done.",hint:"Every row has the same length, so any row can tell you."},"matrix-shape-can-multiply":{task:"Return whether the product A × B exists.",hint:"Each entry pairs a row of A with a column of B, number by number. Which two sizes must agree?"}},steps:[{title:"One entry of a product",task:"Return the entry of A × B in the given row and column, without computing the rest.",fn:"productEntry(A, B, row, col)",example:[[[[1,2],[3,4]],[[2,1],[0,3]],1,0],6],more:[[[[1,2],[3,4]],[[2,1],[0,3]],0,1],[[[1,0,2]],[[4],[5],[6]],0,0]],solution:`return A[row].reduce((sum, value, k) => sum + value * B[k][col], 0);
`,hint:"Walk along the row of A and down the column of B at the same time.",learned:"One entry needs one row of A and one column of B, and nothing else."},{title:"A column goes missing",task:"multiply should return A × B. It works for square matrices, but for a 2 × 2 times a 2 × 3 matrix the last column is missing. Find out why.",fn:"multiply(A, B)",example:[[[[1,2],[3,4]],[[1,0,2],[0,1,3]]],[[1,2,8],[3,4,18]]],more:[[[[1,2,3]],[[1],[2],[3]]],[[[1,2],[3,4]],[[0,1],[1,0]]]],broken:`return A.map((row) => (
  B.map((_, col) => row.reduce((sum, value, k) => sum + value * B[k][col], 0))
));
`,solution:`return A.map((row) => (
  B[0].map((_, col) => row.reduce((sum, value, k) => sum + value * B[k][col], 0))
));
`,hint:"How many columns must the result have? What does B.map count?",learned:"Square test cases hide mixed-up dimensions. Always test with a shape that is not square."},{title:"Count the work",task:"shapes lists [rows, columns] of matrices that are multiplied from left to right. Return the number of single multiplications, or null if two neighbours do not fit.",fn:"chainCost(shapes)",example:[[[[2,3],[3,4]]],24],more:[[[[10,2],[2,50],[50,1]]],[[[2,3],[4,5]]],[[[5,5]]]],solution:`const [rows] = shapes[0];
let cost = 0;
for (let i = 1; i < shapes.length; i += 1) {
  if (shapes[i - 1][1] !== shapes[i][0]) return null;
  cost += rows * shapes[i][0] * shapes[i][1];
}
return cost;
`,hint:"Multiplying from the left keeps the number of rows of the first matrix.",learned:"The first matrix fixes the rows of every result in between, so the order decides the price."}]}},"matrix-decompositions":{path:[{ask:"What is the point of splitting a matrix into factors?",pick:"The factors are easier to work with",not:[["The factors hold more information than the matrix","Their product is the same matrix."],["The matrix becomes smaller","Exact factors often need as many numbers."]],why:"Triangular, orthogonal and diagonal matrices make solving and analysing simple."},{ask:"L has the rows [1, 0] and [{l}, 1]. U has the rows [{a}, {b}] and [0, 5]. What is the bottom-right entry of L × U?",with:{l:[2,3],a:[4,1],b:[1,-2]},answer:"l * b + 5",traps:{5:"The first row of U contributes too.","l * a":"That is the bottom-left entry."},steps:["Row 2 of L: [{l}, 1]. Column 2 of U: [{b}, 5].","{l} × {b} = {= l*b}, plus 5.","{= l*b+5}."]},{ask:"Solving with LU takes about n³/3 steps once and 2n² for each right-hand side. With n = {n} and {k} right-hand sides, how many million steps is that?",with:{n:[300,600],k:[10,100]},answer:"(n ^ 3 / 3 + 2 * n ^ 2 * k) / 1000000",traps:{"k * (n ^ 3 / 3 + 2 * n ^ 2) / 1000000":"The factors are computed only once."},steps:["Once: {n}³ ÷ 3 = {= n^3/3/1000000} million.","Each time: 2 × {n}² × {k} = {= 2*n^2*k/1000000} million.","Total: {= (n^3/3+2*n^2*k)/1000000} million."]},{ask:"Elimination stops because the first entry is 0, though the matrix can be inverted. What do you do?",pick:"Swap two rows",not:[["Replace the 0 by a tiny number","That causes huge rounding errors."],["Give up, the matrix is singular","It is not. Only the order of the rows is unlucky."]],why:"This is pivoting. Libraries always do it."},{ask:"You must find the most important directions of a 500 × 20 data table. Which factorisation?",pick:"SVD",not:[["LU, the fastest one","It solves square systems and does not rank directions."],["Cholesky","It needs a square, symmetric, positive matrix."]],why:"The SVD works for any shape and sorts the directions by strength."}],build:{title:"Solve with LU and pivoting",task:"Solve A × x = b for a square, invertible A. In every column, swap the row with the largest absolute value to the top, eliminate below it, and then substitute backwards. Do not change the inputs.",fn:"solve(A, b)",example:[[[[0,2],[4,1]],[4,9]],[1.75,2]],more:[[[[2,1,-1],[-3,-1,2],[-2,1,2]],[8,-11,-3]],[[[5]],[10]]],hints:["Append b to A as an extra column, so that swaps affect both.","Subtract factor × pivot row, with factor = row[column] ÷ pivot.","Solve from the last row upwards."],solution:`const rows = A.map((row, index) => [...row, b[index]]);
const n = rows.length;
for (let column = 0; column < n; column += 1) {
  let pivot = column;
  for (let row = column + 1; row < n; row += 1) {
    if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
  }
  [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
  for (let row = column + 1; row < n; row += 1) {
    const factor = rows[row][column] / rows[column][column];
    rows[row] = rows[row].map((value, index) => value - factor * rows[column][index]);
  }
}
const x = new Array(n).fill(0);
for (let row = n - 1; row >= 0; row -= 1) {
  const known = x.reduce((sum, value, index) => sum + value * rows[row][index], 0);
  x[row] = (rows[row][n] - known) / rows[row][row];
}
return x;
`},drills:{warmups:{"transpose-full":{task:"Turn rows into columns: the first row of the result is the first column of A.",hint:"The new row j walks down column j of A. Which index changes in the inner loop?"}},steps:[{title:"Solve from the bottom up",task:"U is upper triangular with a non-zero diagonal. Return x with U × x = y. The last row has only one unknown, so start there.",fn:"backSubstitute(U, y)",example:[[[[2,1],[0,4]],[5,4]],[2,1]],more:[[[[1,2,3],[0,1,4],[0,0,2]],[14,14,6]],[[[5]],[10]]],solution:`const x = Array(y.length).fill(0);
for (let row = y.length - 1; row >= 0; row -= 1) {
  let rest = y[row];
  for (let col = row + 1; col < y.length; col += 1) rest -= U[row][col] * x[col];
  x[row] = rest / U[row][row];
}
return x;
`,hint:"Subtract everything you already know from the right side, then divide by the diagonal.",learned:"A triangular system needs no elimination. That is why factorisations aim for triangles."},{title:"Elimination forgets half of the equation",task:"eliminate should clear the entries of column col below the diagonal and return { A, b }, so that the solution of A × x = b does not change. The matrix looks right, but the solutions are wrong.",fn:"eliminate(A, b, col)",example:[[[[2,1],[4,5]],[3,9],0],{A:[[2,1],[0,3]],b:[3,3]}],more:[[[[1,1,1],[2,3,1],[1,0,4]],[6,11,13],0],[[[1,2],[0,3]],[4,6],0]],broken:`const nextA = A.map((row) => [...row]);
const nextB = [...b];
for (let row = col + 1; row < A.length; row += 1) {
  const factor = A[row][col] / A[col][col];
  nextA[row] = A[row].map((value, k) => value - factor * A[col][k]);
}
return { A: nextA, b: nextB };
`,solution:`const nextA = A.map((row) => [...row]);
const nextB = [...b];
for (let row = col + 1; row < A.length; row += 1) {
  const factor = A[row][col] / A[col][col];
  nextA[row] = A[row].map((value, k) => value - factor * A[col][k]);
  nextB[row] = b[row] - factor * b[col];
}
return { A: nextA, b: nextB };
`,hint:"Compare what happens to a row of A with what happens to its number in b.",learned:"A row is an equation. Whatever you do to the left side you must do to the right side."},{title:"Split into L and U",task:"Return { L, U } with L × U = A. U is what elimination leaves, and L holds the factors you used, with ones on the diagonal. No row swaps are needed here.",fn:"splitLU(A)",example:[[[[2,1],[4,5]]],{L:[[1,0],[2,1]],U:[[2,1],[0,3]]}],more:[[[[1,2,0],[3,8,1],[0,4,5]]],[[[3]]]],solution:`const U = A.map((row) => [...row]);
const L = A.map((row, i) => row.map((_, j) => (i === j ? 1 : 0)));
for (let col = 0; col < A.length; col += 1) {
  for (let row = col + 1; row < A.length; row += 1) {
    const factor = U[row][col] / U[col][col];
    L[row][col] = factor;
    U[row] = U[row].map((value, k) => value - factor * U[col][k]);
  }
}
return { L, U };
`,hint:"Store each factor at the place of the entry that it removes.",learned:"L is a logbook of the elimination. With it, a new right side costs only two triangular solves."}]}},"fundamental-subspaces":{path:[{ask:"The null space of A holds all x for which…",pick:"A × x is 0",not:[["A × x equals x","Those are eigenvectors with eigenvalue 1."],["x itself is the zero vector","The zero vector is always in it, but often not alone."]],why:"These are the inputs that A cannot see."},{ask:"A matrix has {m} rows, {n} columns and rank {r}. How many dimensions does its null space have?",with:{m:[3,5],n:[6,8],r:[2,3]},answer:"n - r",traps:{"m - r":"That is the left null space. The inputs have as many dimensions as there are columns."},steps:["Inputs live in {n} dimensions.","{r} of them reach the output.","{n} − {r} = {= n-r} are lost."]},{ask:"The columns of A are [1, 2] and [{k}, {= 2*k}]. What is the rank of A?",with:{k:[2,3,-1]},answer:1,traps:{2:"The second column is a multiple of the first."},steps:["[{k}, {= 2*k}] = {k} × [1, 2].","Both columns point along the same line.","So the rank is 1."]},{ask:"A × x = b has no exact solution. What does that say about b?",pick:"It lies outside the column space",not:[["It lies in the null space","The null space holds inputs, not outputs."],["It is too large","Its size does not matter, only its direction."]],why:"A × x can only reach mixtures of the columns of A."},{ask:"Two different weight vectors give exactly the same predictions on all data. What do you know?",pick:"Their difference is in the null space of the data",not:[["One of them was computed wrongly","Both can be perfectly valid."],["The data has more rows than it has columns","Too few independent rows is the usual reason."]],why:"X × w₁ = X × w₂ means X × (w₁ − w₂) = 0. Regularisation picks one of them."}],build:{title:"Rank and null space by elimination",task:"Bring A into reduced row echelon form (treat values below 1e-9 as 0) and return { rank, nullity, basis }. basis holds one null-space vector for each free column in order: 1 at its own free column, 0 at the other free columns.",fn:"nullSpace(A)",example:[[[[1,2,3],[2,4,6]]],{rank:1,nullity:2,basis:[[-2,1,0],[-3,0,1]]}],more:[[[[1,0],[0,1]]],[[[0,1,2],[0,0,3]]],[[[1,1,1],[1,2,3],[2,3,4]]]],hints:["In reduced form each pivot is 1 and stands alone in its column.","For a free column f, the entry at pivot column p is −(value in row of p, column f).","Remember which column belongs to each pivot row."],solution:`const rows = A.map((row) => [...row]);
const width = A[0].length;
const pivots = [];
for (let column = 0; column < width && pivots.length < rows.length; column += 1) {
  const top = pivots.length;
  const found = rows.findIndex((row, index) => index >= top && Math.abs(row[column]) > 1e-9);
  if (found === -1) continue;
  [rows[top], rows[found]] = [rows[found], rows[top]];
  const lead = rows[top][column];
  rows[top] = rows[top].map((value) => value / lead);
  rows.forEach((row, index) => {
    if (index === top) return;
    const factor = row[column];
    rows[index] = row.map((value, k) => value - factor * rows[top][k]);
  });
  pivots.push(column);
}
const free = Array.from({ length: width }, (_, column) => column).filter((column) => !pivots.includes(column));
const basis = free.map((column) => {
  const vector = new Array(width).fill(0);
  vector[column] = 1;
  pivots.forEach((pivot, row) => { vector[pivot] = 0 - rows[row][column]; });
  return vector;
});
return { rank: pivots.length, nullity: free.length, basis };
`},drills:{warmups:{"matrix-vector-full":{task:"Return A × x. The helper dot is ready to use.",hint:"Each row of A gives one number of the result."}},steps:[{title:"Is it in the null space?",task:"Return true if A sends x to the zero vector. Allow an error of 1e-9 for each entry.",fn:"inNullSpace(A, x)",example:[[[[1,2],[2,4]],[2,-1]],!0],more:[[[[1,2],[2,4]],[1,1]],[[[.1,.2,-.3]],[1,1,1]]],solution:`return A.every((row) => Math.abs(row.reduce((sum, value, i) => sum + value * x[i], 0)) < 1e-9);
`,hint:"Every row of A must give 0 with x.",learned:"With decimals an exact 0 is rare, so compare with a small tolerance."},{title:"Same line or not?",task:"sameLine should say whether two vectors that are not zero lie on one line. It fails as soon as an entry is 0.",fn:"sameLine(u, v)",example:[[[1,0],[3,0]],!0],more:[[[1,2],[2,4]],[[0,1],[1,0]],[[1,2,3],[2,4,7]]],broken:`const ratio = u[0] / v[0];
return u.every((value, i) => Math.abs(value / v[i] - ratio) < 1e-9);
`,solution:`return u.every((a, i) => v.every((_, j) => Math.abs(a * v[j] - u[j] * v[i]) < 1e-9));
`,hint:"u[i] / v[i] = u[j] / v[j] can be written without any division.",learned:"Multiply crosswise instead of dividing, and zeros stop being a special case."},{title:"Count the independent rows",task:"Return the rank of A. Clear one column at a time, always using the largest entry that is left in that column. Treat values below 1e-9 as 0.",fn:"rank(A)",example:[[[[1,2],[2,4]]],1],more:[[[[0,1,2],[1,0,3],[1,1,5]]],[[[1,0],[0,1],[1,1]]],[[[0,0]]]],solution:`const M = A.map((row) => [...row]);
let found = 0;
for (let col = 0; col < M[0].length && found < M.length; col += 1) {
  let best = found;
  for (let row = found; row < M.length; row += 1) if (Math.abs(M[row][col]) > Math.abs(M[best][col])) best = row;
  if (Math.abs(M[best][col]) < 1e-9) continue;
  [M[found], M[best]] = [M[best], M[found]];
  for (let row = found + 1; row < M.length; row += 1) {
    const factor = M[row][col] / M[found][col];
    M[row] = M[row].map((value, k) => value - factor * M[found][k]);
  }
  found += 1;
}
return found;
`,hint:"Keep a counter of pivots. It is also the next row to fill.",learned:"Columns without a pivot are free, and each of them adds one direction to the null space."}]}},"least-squares-projection":{path:[{ask:"Least squares cannot hit all points. What does it minimise?",pick:"The sum of squared vertical misses",not:[["The number of points that it misses","It may miss every single point."],["The largest miss","That is a different criterion."]],why:"Squares punish large misses and make the solution easy to compute."},{ask:"The line y = w × x (no intercept) should fit the points (1, {a}) and (2, {b}). What is the best w?",with:{a:[1,3],b:[4,5]},answer:"(a + 2 * b) / 5",traps:{"(a + b) / 3":"Weight each point by its x. Use Σxy ÷ Σx².","(a + b / 2) / 2":"That averages the slopes, which is not the same."},steps:["Σxy = 1 × {a} + 2 × {b} = {= a+2*b}.","Σx² = 1 + 4 = 5.","w = {= a+2*b} ÷ 5 = {= (a+2*b)/5}."]},{ask:"You project b = [{p}, {q}] onto the direction [1, 1]. What is the length of the leftover?",with:{p:[5,1],q:[1,3,7]},answer:"abs(p - q) / sqrt(2)",traps:{"abs(p - q)":"The leftover has two entries. Take its length."},steps:["Projection: both entries become {= (p+q)/2}.","Leftover: [{= (p-q)/2}, {= (q-p)/2}].","Length: {= abs(p-q)/sqrt(2)}."]},{ask:"You found a solution, but the leftover is not at right angles to the columns of A. What does that mean?",pick:"It is not the best solution",not:[["The data contains no noise","Noise does not affect this rule."],["The leftover must be 0","It is 0 only for a perfect fit."]],why:"As long as the leftover leans towards a column, moving along that column improves the fit."},{ask:"Two input columns are almost identical, and the fitted weights are +1,000 and −998. What do you do?",pick:"Drop one or add a small penalty",not:[["Keep both, because the fit is so good","They will swing wildly with a little new data."],["Round them to whole numbers","They almost cancel, so rounding ruins the fit."]],why:"The data cannot tell the two columns apart. Only the sum of the weights is well known."}],build:{title:"Fit a line and prove it is best",task:"Fit y = slope × x + intercept with least squares. Return { slope, intercept, leftover, checks }, where leftover is the list y − prediction and checks is [Σ leftover, Σ leftover × x]. Both checks should be 0.",fn:"fitLine(x, y)",example:[[[0,1,2],[1,3,4]],{slope:1.5,intercept:1.1667,leftover:[-.1667,.3333,-.1667],checks:[0,0]}],more:[[[1,2,3,4],[2,1,4,3]],[[-1,1],[0,2]]],hints:["Slope = Σ(x − x̄)(y − ȳ) ÷ Σ(x − x̄)².","The line passes through the point of the averages.","The checks are the right-angle conditions."],solution:`const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
const [centreX, centreY] = [mean(x), mean(y)];
const slope = x.reduce((sum, value, i) => sum + (value - centreX) * (y[i] - centreY), 0)
  / x.reduce((sum, value) => sum + (value - centreX) ** 2, 0);
const intercept = centreY - slope * centreX;
const leftover = y.map((value, i) => value - slope * x[i] - intercept);
return {
  slope,
  intercept,
  leftover,
  checks: [leftover.reduce((sum, value) => sum + value, 0), leftover.reduce((sum, value, i) => sum + value * x[i], 0)],
};
`},drills:{warmups:{"least-squares-prediction":{task:"Return what the model predicts for all rows of A when the weights are x.",hint:"One prediction per row, each a weighted sum. A helper does that already."},"least-squares-residual-vector":{task:"Return the misses of a fit, one per point: positive where the prediction yHat is too low.",hint:"If the target is 5 and the prediction 3, the miss is +2."}},steps:[{title:"The best line through zero",task:"Return the slope w of y = w × x with the smallest sum of squared misses. Weight every point by its x.",fn:"bestSlope(x, y)",example:[[[1,2],[3,4]],2.2],more:[[[1,2,3],[2,4,6]],[[-1,2],[1,1]]],solution:`const xy = x.reduce((sum, value, i) => sum + value * y[i], 0);
const xx = x.reduce((sum, value) => sum + value * value, 0);
return xy / xx;
`,hint:"The slope is one sum divided by another. Both contain x.",learned:"This is the projection of y onto x, written with numbers."},{title:"The line misses the middle",task:"fitLine should return { slope, intercept } of the best line. The result is only right when the line goes through zero.",fn:"fitLine(x, y)",example:[[[1,2,3],[3,5,7]],{slope:2,intercept:1}],more:[[[0,1,2],[1,1,4]],[[1,2],[2,4]]],broken:`const n = x.length;
const meanX = x.reduce((a, b) => a + b, 0) / n;
const meanY = y.reduce((a, b) => a + b, 0) / n;
const xy = x.reduce((sum, value, i) => sum + value * y[i], 0);
const xx = x.reduce((sum, value) => sum + value * value, 0);
const slope = xy / xx;
return { slope, intercept: meanY - slope * meanX };
`,solution:`const n = x.length;
const meanX = x.reduce((a, b) => a + b, 0) / n;
const meanY = y.reduce((a, b) => a + b, 0) / n;
const xy = x.reduce((sum, value, i) => sum + (value - meanX) * (y[i] - meanY), 0);
const xx = x.reduce((sum, value) => sum + (value - meanX) ** 2, 0);
const slope = xy / xx;
return { slope, intercept: meanY - slope * meanX };
`,hint:"Shift all points so that their middle lies at zero. Then the first exercise applies.",learned:"With an intercept the slope depends on distances from the means, not from zero."},{title:"Is this the best fit?",task:"Return true if no other weights fit better: the leftover b − A × w is at right angles to every column of A. Allow 1e-6.",fn:"isBestFit(A, b, w)",example:[[[[1],[2]],[3,4],[2.2]],!0],more:[[[[1],[2]],[3,4],[2]],[[[1,0],[1,1],[1,2]],[1,3,5],[1,2]]],solution:`const leftover = b.map((value, i) => value - A[i].reduce((sum, a, j) => sum + a * w[j], 0));
return A[0].every((_, j) => Math.abs(A.reduce((sum, row, i) => sum + row[j] * leftover[i], 0)) < 1e-6);
`,hint:"Compute the leftover first, then its dot product with each column.",learned:"You can check a least-squares solution without solving anything."}]}},pseudoinverse:{path:[{ask:"When do you need a pseudoinverse instead of an inverse?",pick:"When the matrix is not square or is singular",not:[["When the matrix is too large for the memory","Size alone is no reason."],["When the entries are negative","Signs do not matter."]],why:"It gives the best possible answer where no exact inverse exists."},{ask:"A has the singular values {a} and 0. What is the largest singular value of its pseudoinverse?",with:{a:[2,4,5]},answer:"1 / a",traps:{a:"The values that are not 0 get inverted."},steps:["{a} becomes 1 ÷ {a} = {= 1/a}.","0 stays 0. It is not inverted.","The largest is {= 1/a}."]},{ask:"x + y = {s} has endless solutions. The pseudoinverse picks the shortest one. What is x?",with:{s:[2,6,10]},answer:"s / 2",traps:{s:"Then y = 0, and the length is {s} instead of {= s/sqrt(2)}."},steps:["The shortest solution points along [1, 1].","So x = y.","x = {s} ÷ 2 = {= s/2}."]},{ask:"A singular value is 0.0000000001 because of rounding. You invert it. What happens?",pick:"Noise is multiplied by ten billion",not:[["Nothing, tiny values do not matter","Inverting makes them huge."],["The result becomes exact","It becomes useless."]],why:"Treat values below a cut-off as 0."},{ask:"You have 10 examples and 50 features. What does w = pinv(X) × y give you?",pick:"The smallest weights that fit exactly",not:[["The only weights that fit these examples","Many weight vectors fit when features outnumber examples."],["An error message","The pseudoinverse always exists."]],why:"Small weights are a mild form of regularisation. Still check on new data."}],build:{title:"Pseudoinverse of a rank-1 or full 2-column matrix",task:"A has two columns. If the columns are independent, return (AᵀA)⁻¹Aᵀ. Otherwise return Aᵀ ÷ (sum of all squared entries), which is right for rank 1. Treat a determinant of AᵀA below 1e-9 as 0.",fn:"pinv(A)",example:[[[[1,1],[1,1]]],[[.25,.25],[.25,.25]]],more:[[[[1,0],[0,2],[0,0]]],[[[1,2],[3,4],[5,6]]],[[[2,4]]]],hints:["AᵀA is a 2 × 2 matrix [[a, b], [b, d]].","Its inverse is [[d, −b], [−b, a]] ÷ (ad − b²).","The result has 2 rows and as many columns as A has rows."],solution:`const dot = (i, j) => A.reduce((sum, row) => sum + row[i] * row[j], 0);
const [a, b, d] = [dot(0, 0), dot(0, 1), dot(1, 1)];
const determinant = a * d - b * b;
if (determinant < 1e-9) return [0, 1].map((column) => A.map((row) => row[column] / (a + d)));
return [
  A.map((row) => (d * row[0] - b * row[1]) / determinant),
  A.map((row) => (a * row[1] - b * row[0]) / determinant),
];
`},drills:{warmups:{"pseudoinverse-threshold-singular-values":{task:"Invert one singular value for the pseudoinverse. Values below the tolerance are only noise and must not blow up.",hint:"What does the pseudoinverse put in place of 1 ÷ 0?"},"pseudoinverse-apply":{task:"You already have the pseudoinverse of A. Return the best x for A × x = b.",hint:"With a normal inverse you would multiply it by b."}},steps:[{title:"The shortest solution",task:"One equation a · x = b has endless solutions. Return the shortest one. It points in the direction of a.",fn:"shortestSolution(a, b)",example:[[[1,1],6],[3,3]],more:[[[3,4],50],[[2,0,1],5]],solution:`const length2 = a.reduce((sum, value) => sum + value * value, 0);
return a.map((value) => (value * b) / length2);
`,hint:"x = a × factor. Which factor makes a · x equal b?",learned:"Anything at right angles to a would only make x longer without helping."},{title:"Rounding noise takes over",task:"invertValues should invert singular values and turn those that are only rounding noise into 0. Noise means less than 1e-10 times the largest value. The result contains huge numbers.",fn:"invertValues(values)",example:[[[4,2,1e-15]],[.25,.5,0]],more:[[[.001,5e-4]],[[5,0]]],broken:`return values.map((value) => (value === 0 ? 0 : 1 / value));
`,solution:`const limit = 1e-10 * Math.max(...values);
return values.map((value) => (value > limit ? 1 / value : 0));
`,hint:"1e-15 is not equal to 0. Compare with the largest value.",learned:"What counts as zero depends on the largest value, not on a fixed number."},{title:"Check a pseudoinverse",task:"Return true if P could be the pseudoinverse of A, by testing the two rules A·P·A = A and P·A·P = P to within 1e-6.",fn:"passesRules(A, P)",example:[[[[2,0],[0,0]],[[.5,0],[0,0]]],!0],more:[[[[2,0],[0,0]],[[.5,0],[0,1]]],[[[1,2]],[[.2],[.4]]],[[[1,2]],[[1],[2]]]],solution:`const times = (X, Y) => X.map((row) => Y[0].map((_, j) => row.reduce((sum, value, k) => sum + value * Y[k][j], 0)));
const same = (X, Y) => X.every((row, i) => row.every((value, j) => Math.abs(value - Y[i][j]) < 1e-6));
return same(times(times(A, P), A), A) && same(times(times(P, A), P), P);
`,hint:"Write two small helpers, one to multiply and one to compare.",learned:"The pseudoinverse is defined by rules, so any candidate can be tested."}]}},"change-of-basis":{path:[{ask:"You change the basis. What happens to the vector itself?",pick:"Nothing, only its coordinates change",not:[["It gets longer or shorter with the new axes","The arrow stays where it is."],["It rotates","Your axes moved, not the arrow."]],why:"It is the same arrow, described with other axes."},{ask:"The new basis is [2, 0] and [0, {k}]. A vector is [{x}, {= k*3}] in the usual coordinates. What is its first new coordinate?",with:{k:[4,5],x:[6,10,-8]},answer:"x / 2",traps:{"x * 2":"A longer axis needs fewer steps."},steps:["You need c with c × [2, 0] = [{x}, 0].","c = {x} ÷ 2.","{= x/2}."]},{ask:"The basis vectors are [1, 1] and [1, −1]. The new coordinates are ({a}, {b}). What is the first number in the usual coordinates?",with:{a:[3,5],b:[1,2,-4]},answer:"a + b",traps:{"a - b":"That is the second number."},steps:["{a} × [1, 1] = [{a}, {a}].","{b} × [1, −1] = [{b}, {= -b}].","First number: {= a+b}."]},{ask:"You applied P and then forgot to go back with P⁻¹ before you plotted. What do you see?",pick:"The right data on the wrong axes",not:[["Random numbers","Nothing was lost."],["Only the half of the data that P could reach","All points are there."]],why:"Every result must be read in the basis it was computed in."},{ask:"Raising a matrix to the power 100 is slow. Which basis makes it easy?",pick:"Its eigenvectors",not:[["The usual one","There you need many full products."],["A random one","It does not simplify anything."]],why:"In that basis the matrix only stretches, so you raise single numbers to a power."}],build:{title:"A transformation seen from another basis",task:"B holds the new basis vectors as columns (2 × 2, invertible). Return { coordinates, matrix }: the coordinates of v in the new basis, B⁻¹v, and the transformation A written in it, B⁻¹AB.",fn:"changeBasis(A, B, v)",example:[[[[2,1],[1,2]],[[1,1],[1,-1]],[3,1]],{coordinates:[2,1],matrix:[[3,0],[0,1]]}],more:[[[[1,2],[3,4]],[[2,0],[0,1]],[4,5]],[[[0,-1],[1,0]],[[1,1],[0,1]],[1,1]]],hints:["The inverse of [[a, b], [c, d]] is [[d, −b], [−c, a]] ÷ (ad − bc).","Treat v as a matrix with one column, and one helper is enough.","Read B⁻¹AB from right to left: into the old basis, transform, and back."],solution:`const matmul = (X, Y) => X.map((row) => Y[0].map((_, j) => row.reduce((sum, value, k) => sum + value * Y[k][j], 0)));
const [[a, b], [c, d]] = B;
const determinant = a * d - b * c;
const inverse = [[d / determinant, -b / determinant], [-c / determinant, a / determinant]];
return {
  coordinates: matmul(inverse, v.map((value) => [value])).map(([value]) => value),
  matrix: matmul(matmul(inverse, A), B),
};
`},drills:{warmups:{"basis-coordinate-one":{task:"The basis vectors have length 1 and stand at right angles. Return how far v reaches along one of them.",hint:"This is the shadow of v on the basis vector. Pair up the numbers."}},steps:[{title:"Back to the usual axes",task:"coords are the coordinates in a basis, given as a list of basis vectors. Return the vector in the usual coordinates.",fn:"toUsual(coords, basis)",example:[[[2,1],[[1,1],[1,-1]]],[3,1]],more:[[[3,0],[[0,2],[5,5]]],[[1,1,1],[[1,0,0],[0,2,0],[0,0,3]]]],solution:`return basis[0].map((_, i) => coords.reduce((sum, c, k) => sum + c * basis[k][i], 0));
`,hint:"Take each basis vector as often as its coordinate says, and add up.",learned:"Coordinates are a recipe: how much of each basis vector to mix."},{title:"The slanted basis",task:"coordinates should return c with c₁·b₁ + c₂·b₂ = v. It works for axes of length 1 at right angles and fails for any other basis.",fn:"coordinates(v, basis)",example:[[[3,1],[[1,1],[1,-1]]],[2,1]],more:[[[4,3],[[1,0],[0,1]]],[[5,2],[[1,0],[1,1]]]],broken:`return basis.map((b) => b[0] * v[0] + b[1] * v[1]);
`,solution:`const [[a, c], [b, d]] = basis;
const det = a * d - b * c;
return [(d * v[0] - b * v[1]) / det, (a * v[1] - c * v[0]) / det];
`,hint:"Two unknowns, two equations. Solve them with the determinant.",learned:"Dot products give coordinates only for unit axes at right angles. Otherwise you must solve a system."},{title:"A high power, the easy way",task:"The basis holds eigenvectors of a matrix, with length 1 and at right angles. values are the eigenvalues. Return the matrix applied n times to v, without building the matrix.",fn:"applyPower(basis, values, v, n)",example:[[[[1,0],[0,1]],[2,3],[1,1],3],[8,27]],more:[[[[.6,.8],[-.8,.6]],[2,.5],[1,2],4],[[[1,0],[0,1]],[5,1],[2,2],0]],solution:`const coords = basis.map((b, k) => b.reduce((sum, value, i) => sum + value * v[i], 0) * values[k] ** n);
return v.map((_, i) => coords.reduce((sum, c, k) => sum + c * basis[k][i], 0));
`,hint:"Three steps: into the basis, scale, and back.",learned:"In the right basis a matrix power becomes the power of a few numbers."}]}},"condition-number":{path:[{ask:"What does a large condition number warn you about?",pick:"Small input errors can become large output errors",not:[["The matrix has entries that are too large to store exactly","You can scale a matrix without changing this number."],["The matrix has many rows","Size does not matter."]],why:"It is the worst-case factor between relative errors."},{ask:"The largest singular value is {a} and the smallest is {b}. What is the condition number?",with:{a:[100,50],b:[.5,.01,2]},answer:"a / b",traps:{"a * b":"Divide the largest by the smallest."},steps:["Largest ÷ smallest.","{a} ÷ {b}.","{= a/b}."]},{ask:"You compute with 16 digits, and the condition number is 10^{k}. About how many digits of the result can you trust?",with:{k:[3,5,6,12]},answer:"16 - k",traps:{k:"Those are the digits you lose."},steps:["You start with 16 digits.","You can lose about {k}.","16 − {k} = {= 16-k}."]},{ask:"You solve least squares through AᵀA and the result is bad, although A looks acceptable. Why?",pick:"The condition number was squared",not:[["The product AᵀA is not symmetric any more","It always is."],["AᵀA is larger than A","It is usually smaller."]],why:"With 10⁸ for A you get 10¹⁶ for AᵀA, and no digits are left. Use QR."},{ask:"One feature is in metres and another in nanometres, and gradient descent crawls. What is the cheapest fix?",pick:"Scale the features",not:[["Use more decimals","The path would still zigzag."],["Take more steps","It works but costs far more."]],why:"Scaling makes the valley rounder, which lowers the condition number."}],build:{title:"Condition number of a 2 × 2 matrix",task:"Return { condition, relativeChange }. condition is the ratio of the singular values, the roots of the eigenvalues of AᵀA, or Infinity if the smaller one is below 1e-12. relativeChange is ‖Δx‖ ÷ ‖x‖, where x solves Ax = b and x + Δx solves Ax = b + db (null if the condition is Infinity).",fn:"conditionReport(A, b, db)",example:[[[[1,0],[0,.1]],[1,0],[0,.1]],{condition:10,relativeChange:1}],more:[[[[1,1],[1,1.01]],[2,2.01],[0,.01]],[[[2,0],[0,2]],[1,1],[.1,0]]],hints:["For [[p, q], [q, r]] the eigenvalues are (p + r)/2 ± √(((p − r)/2)² + q²).","Δx solves A × Δx = db, so one solver is enough.","Compare relativeChange with ‖db‖ ÷ ‖b‖ to see the amplification."],solution:`const [[a, c], [d, e]] = A;
const [p, q, r] = [a * a + d * d, a * c + d * e, c * c + e * e];
const spread = Math.hypot((p - r) / 2, q);
const largest = Math.sqrt((p + r) / 2 + spread);
const determinant = a * e - c * d;
const smallest = largest ? Math.abs(determinant) / largest : 0;
if (smallest < 1e-12) return { condition: Infinity, relativeChange: null };
const solve = ([u, v]) => [(e * u - c * v) / determinant, (a * v - d * u) / determinant];
return { condition: largest / smallest, relativeChange: Math.hypot(...solve(db)) / Math.hypot(...solve(b)) };
`},drills:{warmups:{"relative-error":{task:"An error of 1 is huge for 2 and nothing for a million. Return the error relative to the size of the true value.",hint:"The size must be positive, even for a true value of −4."},"condition-number-from-singular-values":{task:"Return the condition number, given the singular values.",hint:"How uneven is the stretching? Compare the two extremes."}},steps:[{title:"The worst case for a diagonal matrix",task:"Return the condition number of a diagonal matrix, given its diagonal entries. Signs do not matter. Return Infinity if an entry is 0.",fn:"diagonalCondition(entries)",example:[[[4,-.5,2]],8],more:[[[3,3]],[[1,0]]],solution:`const sizes = entries.map(Math.abs);
const smallest = Math.min(...sizes);
return smallest === 0 ? Infinity : Math.max(...sizes) / smallest;
`,hint:"Compare the strongest and the weakest stretch.",learned:"Scaling the whole matrix changes nothing. Only the spread between directions counts."},{title:"All digits are gone",task:"Return (1 − cos x) ÷ x², which is close to 0.5 for small x. For x = 1e-9 the code returns 0. Rewrite it so that no nearly equal numbers are subtracted. Hint from school: 1 − cos x = 2 sin²(x ÷ 2).",fn:"stableRatio(x)",example:[[1e-9],.5],more:[[1],[.001]],broken:`return (1 - Math.cos(x)) / (x * x);
`,solution:`const half = Math.sin(x / 2);
return (2 * half * half) / (x * x);
`,hint:"cos(1e-9) is rounded to exactly 1. Use the sine form.",learned:"The problem was harmless, the formula was not. Subtracting nearly equal numbers deletes digits."},{title:"How many digits are left?",task:"You compute with 16 digits and lose log10 of the condition number. Return the number of whole digits you can still trust, and never less than 0.",fn:"trustedDigits(largest, smallest)",example:[[100,.01],12],more:[[5,2],[1,1e-20]],solution:`return Math.max(0, Math.floor(16 - Math.log10(largest / smallest)));
`,hint:"Divide, take log10, subtract, round down.",learned:"A condition number of 10¹² leaves about 4 digits, however many the screen shows."}]}},"determinant-volume":{path:[{ask:"What does the determinant of a 2 × 2 matrix measure?",pick:"How much areas grow",not:[["How far single points move","A rotation moves points and has determinant 1."],["The sum of all entries","It is ad − bc."]],why:"A unit square becomes a shape with that area. A minus sign means it was flipped."},{ask:"What is the determinant of [[{a}, {b}], [{c}, {d}]]?",with:{a:[3,5],b:[1,2],c:[2,-1],d:[4]},answer:"a * d - b * c",traps:{"a * d + b * c":"Subtract the second product.","a * b - c * d":"Multiply along the diagonals."},steps:["{a} × {d} = {= a*d}.","{b} × {c} = {= b*c}.","{= a*d} − {= b*c} = {= a*d-b*c}."]},{ask:"A 3 × 3 matrix has determinant {k}. You double all its entries. What is the new determinant?",with:{k:[2,5,-1]},answer:"8 * k",traps:{"2 * k":"Each of the three directions is doubled."},steps:["Volume has three directions.","2 × 2 × 2 = 8.","8 × {k} = {= 8*k}."]},{ask:'A determinant is 0.000001. Someone says "so the matrix is almost singular". Why is that wrong?',pick:"It may just have small entries",not:[["Small determinants are always rounding errors","They can be exact."],["Only a determinant of 0 counts as singular","Being close to singular does matter in practice."]],why:"0.01 times the identity (3 × 3) has this determinant and is perfectly well behaved. Look at the condition number."},{ask:"A normalising flow maps noise to images. Why must it track the determinant?",pick:"Stretching space thins out probability",not:[["To keep all images at the same size","Image size has nothing to do with it."],["To make the network invertible","The design does that. The determinant only measures."]],why:"The total must stay 1, so density falls where volume grows."}],build:{title:"Determinant by elimination",task:"Return the determinant of a square matrix of any size. Use elimination, and swap in the row with the largest pivot. Every swap flips the sign. Return 0 if a pivot is below 1e-12.",fn:"determinant(A)",example:[[[[0,2],[3,4]]],-6],more:[[[[2,0,0],[0,3,0],[0,0,4]]],[[[1,2,3],[4,5,6],[7,8,10]]],[[[1,2],[2,4]]]],hints:["The determinant of a triangular matrix is the product of its diagonal.","Subtracting a multiple of a row changes nothing.","Work on a copy."],solution:`const rows = A.map((row) => [...row]);
let result = 1;
for (let column = 0; column < rows.length; column += 1) {
  let pivot = column;
  for (let row = column + 1; row < rows.length; row += 1) {
    if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
  }
  if (Math.abs(rows[pivot][column]) < 1e-12) return 0;
  if (pivot !== column) {
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    result = -result;
  }
  result *= rows[column][column];
  for (let row = column + 1; row < rows.length; row += 1) {
    const factor = rows[row][column] / rows[column][column];
    rows[row] = rows[row].map((value, index) => value - factor * rows[column][index]);
  }
}
return result;
`},drills:{warmups:{"det2-basic":{task:"Return the determinant of the 2 × 2 matrix M. Test your idea with the identity matrix, which must give 1.",hint:"Multiply along both diagonals."},"det2-area-scale":{task:"A shape has an area of 1. Return its area after the matrix M was applied to it.",hint:"An area is never negative, but a determinant can be."}},steps:[{title:"Triangular is easy",task:"Return the determinant of a triangular matrix of any size.",fn:"triangularDeterminant(M)",example:[[[[2,5],[0,3]]],6],more:[[[[1,0,0],[4,-2,0],[7,1,3]]],[[[7]]]],solution:`return M.reduce((product, row, i) => product * row[i], 1);
`,hint:"Everything off the diagonal has no effect.",learned:"This is why elimination is the fast way to a determinant."},{title:"A sign is wrong",task:"determinant3 should expand along the first row. It is right for diagonal matrices and wrong for most others.",fn:"determinant3([[a, b, c], [d, e, f], [g, h, i]])",example:[[[[1,2,3],[0,1,4],[5,6,0]]],1],more:[[[[2,0,0],[0,3,0],[0,0,4]]],[[[0,1,0],[1,0,0],[0,0,1]]]],broken:`return a * (e * i - f * h) + b * (d * i - f * g) + c * (d * h - e * g);
`,solution:`return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
`,hint:"Swapping two columns must flip the sign. Which term breaks that rule?",learned:"Signs alternate along a row. Diagonal test cases never reveal this mistake."},{title:"The area of any triangle",task:"Return the area of the triangle with the corners p, q and r. It is half of the parallelogram that two of its sides span.",fn:"triangleArea(p, q, r)",example:[[[0,0],[4,0],[0,3]],6],more:[[[1,1],[2,3],[3,5]],[[1,2],[4,1],[3,6]]],solution:`const [ax, ay] = [q[0] - p[0], q[1] - p[1]];
const [bx, by] = [r[0] - p[0], r[1] - p[1]];
return Math.abs(ax * by - ay * bx) / 2;
`,hint:"Make two side vectors that start at the same corner.",learned:"An area of 0 means that the corners lie on one line, which is the same as dependent columns."}]}},"projection-matrices":{path:[{ask:"You project a point twice onto the same line. What does the second projection do?",pick:"Nothing",not:[["It moves the point halfway back","The point is already on the line."],["It moves the point to 0","Only points at right angles go to 0."]],why:"That is the definition of a projection, P × P = P."},{ask:"You project [{a}, {b}] onto the direction [3, 4]. What is the first number of the result?",with:{a:[5,10],b:[0,5]},answer:"(3 * a + 4 * b) / 25 * 3",traps:{"(3 * a + 4 * b) / 5 * 3":"Divide by the squared length, 25.","(3 * a + 4 * b) / 25":"That is the factor. Multiply it by the direction."},steps:["Dot product: {= 3*a+4*b}. Squared length: 25.","Factor: {= (3*a+4*b)/25}.","First number: {= (3*a+4*b)/25*3}."]},{ask:"P projects onto a {r}-dimensional subspace of a {n}-dimensional space. What is the sum of the diagonal of P?",with:{r:[2,3],n:[5,10]},answer:"r",traps:{n:"That would be the identity.","n - r":"That belongs to the projection onto the rest."},steps:["The eigenvalues are 1 ({r} times) and 0.","The diagonal sum equals the sum of the eigenvalues.","So it is {r}."]},{ask:"Your matrix satisfies P × P = P but is not symmetric. What kind of projection is it?",pick:"A slanted one",not:[["None, it is not a projection","P × P = P is enough for a projection."],["One with a rounding error","It can be exact."]],why:"It lands on the right subspace but not at the nearest point."},{ask:"You want to remove one direction, such as brightness, from all feature vectors. Which matrix do you apply?",pick:"I − P",not:[["P","That keeps only the brightness."],["P⁻¹","A projection has no inverse."]],why:"P picks out the direction, and I − P keeps everything else."}],build:{title:"Project onto a plane",task:"The rows of `basis` span a subspace and are independent, but not at right angles. Build a right-angled basis with Gram-Schmidt and return { projection, rest } of v, where rest = v − projection.",fn:"project(v, basis)",example:[[[1,2,3],[[1,0,0],[1,1,0]]],{projection:[1,2,0],rest:[0,0,3]}],more:[[[2,0],[[1,1]]],[[1,1,1,1],[[1,0,1,0],[0,2,1,0]]]],hints:["To make a vector orthogonal, subtract its projection onto each earlier one.","The projection of v onto u is (v·u ÷ u·u) × u.","Add up the projections onto the right-angled vectors."],solution:`const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
const alongAll = (vector, directions) => vector.map((_, axis) => (
  directions.reduce((sum, direction) => sum + (dot(vector, direction) / dot(direction, direction)) * direction[axis], 0)
));
const minus = (a, b) => a.map((value, index) => value - b[index]);
const straight = basis.reduce((done, vector) => [...done, minus(vector, alongAll(vector, done))], []);
const projection = alongAll(v, straight);
return { projection, rest: minus(v, projection) };
`},drills:{warmups:{"projection-unit-vector":{task:"Return the shadow of v on a line. unitBasis has length 1 and points along the line, and scale already says how far to go.",hint:"Walk that far along the direction, in every coordinate."},"projection-nonunit-vector":{task:"Return the shadow of v on the line along b. This time b can have any length.",hint:"Doubling b must not move the shadow. The dot product of b with itself helps."}},steps:[{title:"A matrix for one direction",task:"Return the matrix that projects onto the line along u. u can have any length except 0.",fn:"lineProjection(u)",example:[[[3,4]],[[.36,.48],[.48,.64]]],more:[[[1,0]],[[1,1,2]]],solution:`const length2 = u.reduce((sum, value) => sum + value * value, 0);
return u.map((a) => u.map((b) => (a * b) / length2));
`,hint:"Entry (i, j) contains u[i] × u[j]. Correct for the length of u.",learned:"Every row is a multiple of u, so the matrix has rank 1."},{title:"Too much was removed",task:"removeDirection should return v without its part along u. With u = [1, 0] it works, with u = [2, 0] it overshoots.",fn:"removeDirection(v, u)",example:[[[3,4],[2,0]],[0,4]],more:[[[3,4],[1,0]],[[1,2,3],[1,1,1]]],broken:`const along = v.reduce((sum, value, i) => sum + value * u[i], 0);
return v.map((value, i) => value - along * u[i]);
`,solution:`const along = v.reduce((sum, value, i) => sum + value * u[i], 0);
const length2 = u.reduce((sum, value) => sum + value * value, 0);
return v.map((value, i) => value - (along / length2) * u[i]);
`,hint:"What happens to along × u if u gets twice as long?",learned:"The length of u enters twice, so you divide by the squared length."},{title:"What kind of projection?",task:'Return "none" if P × P is not P, "slanted" if it is a projection but not symmetric, and "right-angled" if it is both. Allow 1e-9.',fn:"projectionKind(P)",example:[[[[1,0],[0,0]]],"right-angled"],more:[[[[1,1],[0,0]]],[[[2,0],[0,1]]],[[[.5,.5],[.5,.5]]]],solution:`const near = (a, b) => Math.abs(a - b) < 1e-9;
const isProjection = P.every((row, i) => row.every((value, j) => (
  near(row.reduce((sum, entry, k) => sum + entry * P[k][j], 0), value)
)));
if (!isProjection) return 'none';
return P.every((row, i) => row.every((value, j) => near(value, P[j][i]))) ? 'right-angled' : 'slanted';
`,hint:"Test P × P against P first, then P against its mirror image.",learned:"Doing it twice changes nothing: that is the whole definition. Symmetry adds the right angle."}]}},"low-rank-approximation":{path:[{ask:"What does a rank-1 matrix look like?",pick:"Every row is a multiple of one row",not:[["It has a single row","It can be any size."],["It has a single number that is not 0","All its entries can be non-zero."]],why:"It is one column times one row."},{ask:"A {m} × {n} image is stored with rank {k}, as {k} columns, {k} rows and {k} strengths. How many numbers is that?",with:{m:[100,1e3],n:[200,500],k:[5,20]},answer:"k * (m + n + 1)",traps:{"k * m * n":"Store the factors, not their products.","k * (m + n)":"Each part also has a strength."},steps:["One part: {m} + {n} + 1 = {= m+n+1}.","{k} parts.","{= k*(m+n+1)} instead of {= m*n}."]},{ask:"The singular values are {a}, {b} and 1. You keep the first. What percentage of the energy (sum of squares) is that?",with:{a:[7,10],b:[1,5]},answer:"100 * a ^ 2 / (a ^ 2 + b ^ 2 + 1)",unit:"%",digits:1,traps:{"100 * a / (a + b + 1)":"Energy uses the squares."},steps:["Squares: {= a^2}, {= b^2} and 1.","Total: {= a^2+b^2+1}.","{= 100*a^2/(a^2+b^2+1)}%."]},{ask:"You compress a photo of random noise to rank 10 and it looks terrible. A portrait looked fine. Why?",pick:"Noise has no pattern to reuse",not:[["The noise image was a much larger file","Size is not the reason."],["Low rank only works for faces","It works for anything with repeated structure."]],why:"The singular values of noise are all similar, so each part you drop hurts equally."},{ask:"How do you choose the rank for a set of customer ratings with gaps?",pick:"Test which rank predicts hidden ratings best",not:[["Take the highest rank possible","It also learns the noise."],["Take the rank with the lowest error on known ratings","That error always falls with the rank."]],why:"Held-out ratings show when more detail stops helping."}],build:{title:"Best rank-1 approximation",task:"Find the strongest direction with power iteration. Start with v = all ones and repeat `rounds` times: u = A·v, then v = Aᵀ·u scaled to length 1. Return { strength, approximation }, where strength is the length of A·v and approximation is (A·v)·vᵀ.",fn:"rankOne(A, rounds)",example:[[[[2,0],[0,1]],30],{strength:2,approximation:[[2,0],[0,0]]}],more:[[[[1,2],[2,4]],5],[[[3,1,2],[1,0,1]],40]],hints:["Aᵀ·u adds up the rows of A, weighted by u.","Dividing by the length keeps the numbers from exploding.","The entry (i, j) of the result is (A·v)[i] × v[j]."],solution:`const forward = (v) => A.map((row) => row.reduce((sum, value, j) => sum + value * v[j], 0));
const backward = (u) => A[0].map((_, j) => A.reduce((sum, row, i) => sum + row[j] * u[i], 0));
let v = A[0].map(() => 1);
for (let round = 0; round < rounds; round += 1) {
  const next = backward(forward(v));
  const length = Math.hypot(...next);
  v = next.map((value) => value / length);
}
const image = forward(v);
return { strength: Math.hypot(...image), approximation: image.map((value) => v.map((weight) => value * weight)) };
`},drills:{warmups:{"low-rank-entry":{task:"A rank-1 matrix is a column u times a row v, scaled by sigma. Return its entry at the given row and column, without building the matrix.",hint:"The entry needs one number from u and one from v."}},steps:[{title:"Add up the parts",task:"Each part is { strength, left, right }. Return the matrix that is the sum of strength × left × rightᵀ over all parts.",fn:"rebuild(parts)",example:[[[{strength:2,left:[1,0],right:[1,1]}]],[[2,2],[0,0]]],more:[[[{strength:3,left:[1,0],right:[0,1]},{strength:1,left:[1,1],right:[1,0]}]]],solution:`return parts[0].left.map((_, i) => (
  parts[0].right.map((__, j) => parts.reduce((sum, { strength, left, right }) => sum + strength * left[i] * right[j], 0))
));
`,hint:"Think of one entry (i, j) and collect what each part adds to it.",learned:"Every matrix is a sum of such simple layers. Low rank means stopping early."},{title:"The energy does not add up",task:"keptEnergy should return the share of the energy in the first k singular values, where energy is the squared value. The result is too small.",fn:"keptEnergy(values, k)",example:[[[4,2,1],1],.7619],more:[[[3,3],1],[[10,1,1],2]],broken:`const total = values.reduce((sum, value) => sum + value, 0);
const kept = values.slice(0, k).reduce((sum, value) => sum + value, 0);
return kept / total;
`,solution:`const energy = (list) => list.reduce((sum, value) => sum + value * value, 0);
return energy(values.slice(0, k)) / energy(values);
`,hint:"What does the task call energy?",learned:"Errors are measured in squares, so large values count far more than their size suggests."},{title:"How small can it be?",task:"Return the smallest rank that keeps at least the given share of the energy.",fn:"neededRank(values, share)",example:[[[7,1,1],.95],1],more:[[[4,4,4,4],.7],[[5,0,0],1]],solution:`const total = values.reduce((sum, value) => sum + value * value, 0);
let kept = 0;
for (let k = 0; k < values.length; k += 1) {
  kept += values[k] * values[k];
  if (kept >= share * total) return k + 1;
}
return values.length;
`,hint:"Add the squares one by one and stop as soon as it is enough.",learned:"A quick drop in the values means strong structure. Equal values mean that nothing can be left out."}]}},pca:{path:[{ask:"What does the first principal component show?",pick:"The direction in which the data varies most",not:[["The most important original column","It is usually a mixture of columns."],["The direction that separates the classes best","PCA never looks at labels."]],why:"Projecting onto it keeps as much spread as one number can."},{ask:"The variances along the components are {a}, {b} and {c}. What percentage do the first two explain?",with:{a:[6,10],b:[3,2],c:[1,4]},answer:"100 * (a + b) / (a + b + c)",unit:"%",digits:1,traps:{"100 * a / (a + b + c)":"That is the first component only."},steps:["First two: {= a+b}.","All: {= a+b+c}.","{= 100*(a+b)/(a+b+c)}%."]},{ask:"The mean is [{m}, 2] and the component is [0.6, 0.8]. What is the score of the point [{x}, 7]?",with:{m:[1,3],x:[6,8]},answer:"0.6 * (x - m) + 4",traps:{"0.6 * x + 5.6":"Subtract the mean first."},steps:["Centred: [{= x-m}, 5].","0.6 × {= x-m} + 0.8 × 5.","{= 0.6*(x-m)+4}."]},{ask:"The first component of a table with height in mm and age in years is almost pure height. Why?",pick:"Millimetres give much larger numbers",not:[["Height matters more than age for most people","PCA knows nothing about meaning."],["Age is a whole number","That makes no difference."]],why:"Standardise columns that have different units."},{ask:"You keep the components that explain 95% of the variance, and your classifier gets worse. How can that be?",pick:"The useful signal had little variance",not:[["PCA changes the order of the rows in the table","Rows stay in order."],["95% is an unlucky number","Any threshold has this risk."]],why:"Large variation is not the same as useful variation."}],build:{title:"PCA on two columns",task:"Return { mean, component, explained } for points with two numbers. Use the covariance matrix (divide by n). component is the unit eigenvector of the larger eigenvalue with a first number ≥ 0, and explained is that eigenvalue ÷ the sum of both. The points are never all equal, and the covariance between the columns is not 0.",fn:"pca2(points)",example:[[[[0,0],[2,2],[4,4]]],{mean:[2,2],component:[.7071,.7071],explained:1}],more:[[[[1,2],[2,1],[3,5],[4,3]]],[[[0,3],[1,1],[2,0]]]],hints:["For [[p, q], [q, r]] the larger eigenvalue is (p + r)/2 + √(((p − r)/2)² + q²).","If q is not 0, [q, λ − p] is an eigenvector.","Flip the sign if the first number is negative."],solution:`const average = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
const mean = [0, 1].map((axis) => average(points.map((point) => point[axis])));
const covariance = (i, j) => average(points.map((point) => (point[i] - mean[i]) * (point[j] - mean[j])));
const [p, q, r] = [covariance(0, 0), covariance(0, 1), covariance(1, 1)];
const largest = (p + r) / 2 + Math.hypot((p - r) / 2, q);
const direction = [q, largest - p];
const scale = Math.hypot(...direction) * (q < 0 ? -1 : 1);
return { mean, component: direction.map((value) => value / scale), explained: largest / (p + r) };
`},drills:{warmups:{"covariance-basic":{task:"Return the covariance of x and y. It is positive when both tend to be above their average at the same time.",hint:"What do you do with two distances from the mean, so that equal signs count as positive?"}},steps:[{title:"Centre the data",task:"Return the points with the mean of each column subtracted.",fn:"centre(points)",example:[[[[1,2],[3,6]]],[[-1,-2],[1,2]]],more:[[[[1,1,1],[2,3,4],[3,5,7]]]],solution:`const mean = points[0].map((_, j) => points.reduce((sum, point) => sum + point[j], 0) / points.length);
return points.map((point) => point.map((value, j) => value - mean[j]));
`,hint:"Compute one mean for each column first.",learned:"Without centring, the first component points to the middle of the cloud and not along it."},{title:"The first component is always the mean",task:"covariance should return the 2 × 2 covariance matrix (divide by n). Moving all points by the same amount must not change it, but it does.",fn:"covariance(points)",example:[[[[1,1],[3,3]]],[[1,1],[1,1]]],more:[[[[101,1],[103,3]]],[[[0,2],[2,0],[1,1]]]],broken:`const n = points.length;
return [0, 1].map((i) => [0, 1].map((j) => (
  points.reduce((sum, point) => sum + point[i] * point[j], 0) / n
)));
`,solution:`const n = points.length;
const mean = [0, 1].map((i) => points.reduce((sum, point) => sum + point[i], 0) / n);
return [0, 1].map((i) => [0, 1].map((j) => (
  points.reduce((sum, point) => sum + (point[i] - mean[i]) * (point[j] - mean[j]), 0) / n
)));
`,hint:"What should be subtracted before multiplying?",learned:"Shifting all the data is a cheap and powerful test for everything that measures spread."},{title:"Spread along a direction",task:"direction has length 1. Return the variance of the centred points along it (divide by n). PCA looks for the direction where this is largest.",fn:"spreadAlong(points, direction)",example:[[[[1,1],[3,3]],[.6,.8]],1.96],more:[[[[0,0],[4,0]],[0,1]],[[[1,2],[2,4],[3,6]],[1,0]]],solution:`const scores = points.map((point) => point.reduce((sum, value, i) => sum + value * direction[i], 0));
const mean = scores.reduce((sum, value) => sum + value, 0) / scores.length;
return scores.reduce((sum, value) => sum + (value - mean) ** 2, 0) / scores.length;
`,hint:"Project each point to one number, then take the variance of these numbers.",learned:"Try a few directions by hand and you do PCA by trial and error. The eigenvector finds the best one at once."}]}},eigenvalue:{path:[{ask:"What is special about an eigenvector of A?",pick:"A only stretches it",not:[["A sends it to the zero vector","Only if its eigenvalue is 0."],["A rotates it by 90°","Then it would change its direction."]],why:"It stays on its own line, and the eigenvalue is the stretch factor."},{ask:"A = [[{a}, {b}], [{b}, {a}]] is applied to [1, 1]. What is the eigenvalue of this vector?",with:{a:[2,5],b:[1,3]},answer:"a + b",traps:{"a - b":"That belongs to [1, −1]."},steps:["First number: {a} + {b} = {= a+b}.","Second number: the same.","So A × [1, 1] = {= a+b} × [1, 1]."]},{ask:"A 2 × 2 matrix has a diagonal sum of {t} and a determinant of {d}. What is its larger eigenvalue?",with:{t:[5,7],d:[6,4]},answer:"(t + sqrt(t ^ 2 - 4 * d)) / 2",traps:{"(t - sqrt(t ^ 2 - 4 * d)) / 2":"That is the smaller one."},steps:["Both add up to {t} and multiply to {d}.","λ² − {t}λ + {d} = 0.","Larger root: {= (t+sqrt(t^2-4*d))/2}."]},{ask:"You apply a matrix 1,000 times and the numbers explode. What do you know?",pick:"An eigenvalue is larger than 1 in size",not:[["All of its eigenvalues must be positive","The sign does not matter, only the size."],["The matrix cannot be inverted","That needs an eigenvalue of 0."]],why:"Each round multiplies that direction by the eigenvalue."},{ask:"You need only the eigenvector with the largest eigenvalue, for a sparse matrix with a million rows. What do you use?",pick:"Power iteration",not:[["The characteristic polynomial","It is hopeless at this size."],["A full decomposition","It computes a million vectors you do not need."]],why:"It only multiplies the matrix with a vector, over and over."}],build:{title:"Power iteration",task:"Return { value, vector, rounds }. Start with a vector of ones. In each round multiply by A and scale to length 1. Stop when no entry changed by more than `tolerance`, or after 1000 rounds. value = v·(A·v). A is symmetric and its strongest eigenvalue is positive.",fn:"strongestEigen(A, tolerance)",example:[[[[2,1],[1,2]],1e-6],{value:3,vector:[.7071,.7071],rounds:2}],more:[[[[3,0],[0,1]],1e-4],[[[4,1,0],[1,3,1],[0,1,2]],.001]],hints:["The start vector is not scaled, so the first round always changes it.","Compare the new vector with the old one entry by entry.","Math.hypot(...v) is the length."],solution:`const apply = (v) => A.map((row) => row.reduce((sum, value, index) => sum + value * v[index], 0));
let vector = A.map(() => 1);
let rounds = 0;
let change = Infinity;
while (change > tolerance && rounds < 1000) {
  const next = apply(vector);
  const length = Math.hypot(...next);
  const scaled = next.map((value) => value / length);
  change = Math.max(...scaled.map((value, index) => Math.abs(value - vector[index])));
  vector = scaled;
  rounds += 1;
}
return { value: apply(vector).reduce((sum, value, index) => sum + value * vector[index], 0), vector, rounds };
`},drills:{warmups:{"eigen-matvec":{task:"Return A × x. You need this to test whether x is an eigenvector.",hint:"The helper rowDot turns one row into one number."}},steps:[{title:"Is it an eigenvector?",task:"Return the eigenvalue if A only stretches v, otherwise null. v is not zero. Allow 1e-9.",fn:"eigenvalueOf(A, v)",example:[[[[2,1],[1,2]],[1,1]],3],more:[[[[2,1],[1,2]],[1,0]],[[[3,0],[0,5]],[0,2]]],solution:`const image = A.map((row) => row.reduce((sum, value, i) => sum + value * v[i], 0));
const at = v.findIndex((value) => value !== 0);
const value = image[at] / v[at];
return image.every((entry, i) => Math.abs(entry - value * v[i]) < 1e-9) ? value : null;
`,hint:"Take the factor from one entry that is not 0, then check all others with it.",learned:"Testing is easy: apply the matrix once and compare directions."},{title:"The numbers explode",task:"powerSteps should repeat v = A × v and return a direction of length 1. After 800 steps it returns NaN.",fn:"powerSteps(A, v, steps)",example:[[[[3,0],[0,2]],[1,1],800],[1,0]],more:[[[[2,1],[1,2]],[1,0],3],[[[0,1],[1,0]],[3,4],1]],broken:`let current = v;
for (let step = 0; step < steps; step += 1) {
  current = A.map((row) => row.reduce((sum, value, i) => sum + value * current[i], 0));
}
const length = Math.hypot(...current);
return current.map((value) => value / length);
`,solution:`let current = v;
for (let step = 0; step < steps; step += 1) {
  const next = A.map((row) => row.reduce((sum, value, i) => sum + value * current[i], 0));
  const length = Math.hypot(...next);
  current = next.map((value) => value / length);
}
return current;
`,hint:"3 to the power 800 is larger than the largest number a computer can store.",learned:"Only the direction matters, so you may rescale in every round. Real libraries do the same."},{title:"Both eigenvalues of a 2 × 2 matrix",task:"Return the two eigenvalues, larger one first, or null if they are not real. They add up to the diagonal sum and multiply to the determinant.",fn:"eigenvalues(M)",example:[[[[2,1],[1,2]]],[3,1]],more:[[[[0,-1],[1,0]]],[[[4,0],[3,-1]]]],solution:`const sum = M[0][0] + M[1][1];
const product = M[0][0] * M[1][1] - M[0][1] * M[1][0];
const inside = sum * sum - 4 * product;
if (inside < 0) return null;
return [(sum + Math.sqrt(inside)) / 2, (sum - Math.sqrt(inside)) / 2];
`,hint:"It is a quadratic equation: λ² − sum·λ + product = 0.",learned:"A rotation has no real eigenvalues, because it leaves no line in place."}]}},svd:{path:[{ask:"The SVD writes any matrix as three steps. Which ones?",pick:"Rotate, stretch, rotate",not:[["Stretch, rotate, stretch","There is one stretch, in the middle."],["Shift, rotate, shift","Matrices never shift the origin."]],why:"Rotations here may include a flip."},{ask:"A = [[{a}, 0], [0, {b}]]. What is its largest singular value?",with:{a:[3,-5],b:[2,-4]},answer:"max(abs(a), abs(b))",traps:{"max(a, b)":"Singular values are never negative. Use the size."},steps:["A stretches the axes by {a} and {b}.","Sizes: {= abs(a)} and {= abs(b)}.","Largest: {= max(abs(a),abs(b))}."]},{ask:"The singular values are {a}, {b} and {c}. What is the error of the best rank-1 approximation (root of the sum of squares of the rest)?",with:{a:[10,20],b:[3,6],c:[4,8]},answer:"sqrt(b ^ 2 + c ^ 2)",traps:{"b + c":"Square, add, and take the root."},steps:["Dropped: {b} and {c}.","{= b^2} + {= c^2} = {= b^2+c^2}.","Root: {= sqrt(b^2+c^2)}."]},{ask:"A 100 × 50 matrix has 50 singular values: three large ones and 47 below 10⁻¹². What is its rank in practice?",pick:3,not:[["50","The tiny ones are rounding noise."],["47","Those are the ones to ignore."]],why:"Compare the values with the largest one and cut off what is lost in rounding."},{ask:"Two people run an SVD on the same data and get vectors with opposite signs. Who is wrong?",pick:"No one, the signs come in pairs",not:[["The one with more negative numbers in it","Both products give the same matrix."],["Both, SVD has one solution only","Only the singular values are fixed."]],why:"Flipping u and v together changes nothing. Do not read meaning into the sign."}],build:{title:"Singular values of a two-column matrix",task:"Return { values, rank, energy }. values are the two singular values, largest first (roots of the eigenvalues of AᵀA). rank counts the values above 1e-7 × the largest. energy is the share of the first in the sum of squares. A is not all zeros.",fn:"singularReport(A)",example:[[[[3,0],[0,4]]],{values:[4,3],rank:2,energy:.64}],more:[[[[1,2],[2,4],[3,6]]],[[[1,0],[1,1],[0,1]]]],hints:["AᵀA is 2 × 2 and symmetric.","The smaller eigenvalue can come out slightly negative. Use Math.max(0, …).","The sum of the squared singular values equals the sum of all squared entries."],solution:`const dot = (i, j) => A.reduce((sum, row) => sum + row[i] * row[j], 0);
const [p, q, r] = [dot(0, 0), dot(0, 1), dot(1, 1)];
const spread = Math.hypot((p - r) / 2, q);
const squares = [(p + r) / 2 + spread, Math.max(0, (p + r) / 2 - spread)];
const values = squares.map(Math.sqrt);
return { values, rank: values.filter((value) => value > 1e-7 * values[0]).length, energy: squares[0] / (p + r) };
`},drills:{warmups:{"low-rank-build":{task:"Build the full matrix from one column u, one row v and a strength sigma.",hint:"Look at the entry in row i and column j. What does it get from u and from v?"}},steps:[{title:"Singular values of two columns",task:"A has two columns. Return its singular values, larger one first. They are the roots of the eigenvalues of AᵀA.",fn:"singularValues(A)",example:[[[[3,0],[0,4]]],[4,3]],more:[[[[1,1],[1,1]]],[[[1,0],[0,2],[2,0]]]],solution:`const p = A.reduce((sum, row) => sum + row[0] * row[0], 0);
const q = A.reduce((sum, row) => sum + row[1] * row[1], 0);
const r = A.reduce((sum, row) => sum + row[0] * row[1], 0);
const middle = (p + q) / 2;
const spread = Math.hypot((p - q) / 2, r);
return [Math.sqrt(middle + spread), Math.sqrt(Math.max(0, middle - spread))];
`,hint:"AᵀA is a 2 × 2 matrix [[p, r], [r, q]]. Rounding can push the smaller eigenvalue just below 0.",learned:"AᵀA is symmetric, so its eigenvalues are never negative and the roots always exist."},{title:"The picture is mirrored",task:"rebuild should return U × Σ × Vᵀ. The columns of U and V are the singular vectors. The result is right only when V is symmetric.",fn:"rebuild(U, values, V)",example:[[[[1,0],[0,1]],[2,1],[[.6,-.8],[.8,.6]]],[[1.2,1.6],[-.8,.6]]],more:[[[[1,0],[0,1]],[3,2],[[1,0],[0,1]]],[[[0,1],[1,0]],[5,1],[[0,1],[-1,0]]]],broken:`return U.map((row) => V.map((_, col) => (
  values.reduce((sum, value, k) => sum + row[k] * value * V[k][col], 0)
)));
`,solution:`return U.map((row) => V.map((_, col) => (
  values.reduce((sum, value, k) => sum + row[k] * value * V[col][k], 0)
)));
`,hint:"Singular vector k is column k of V. Which index comes first?",learned:"Some libraries return V and others Vᵀ. Mixing them up is a classic bug."},{title:"Rank in practice",task:"Return how many singular values are real and not rounding noise. The usual limit is largest value × larger side of the matrix × 2.2e-16.",fn:"numericRank(values, rows, cols)",example:[[[5,2,1e-17],3,3],2],more:[[[1e3,1e-13],2,2],[[1e3,1e-12],2,2],[[0,0],2,2]],solution:`const limit = Math.max(...values) * Math.max(rows, cols) * 2.2e-16;
return values.filter((value) => value > limit).length;
`,hint:"Compute the limit once, then count.",learned:"The rank of a measured matrix is a decision and not a fact. This limit is the common default."}]}},"qr-decomposition":{path:[{ask:"What do Q and R look like?",pick:"Q has right-angled unit columns and R is triangular",not:[["Both are triangular","That is LU."],["Q is diagonal and the columns of R all have length 1","Q is full in general."]],why:"Q gives clean directions, and R tells how to mix them to get A."},{ask:"The first column of A is [{a}, {b}]. What is the first number of the first column of Q?",with:{a:[3,6,5],b:[4,8,12]},answer:"a / sqrt(a ^ 2 + b ^ 2)",traps:{a:"Scale the column to length 1."},steps:["Length: √({= a^2} + {= b^2}) = {= sqrt(a^2+b^2)}.","{a} ÷ {= sqrt(a^2+b^2)}.","{= a/sqrt(a^2+b^2)}."]},{ask:"q₁ = [0.6, 0.8] and the second column of A is [{c}, {d}]. What is the entry of R in row 1, column 2?",with:{c:[5,1],d:[0,5,10]},answer:"0.6 * c + 0.8 * d",traps:{"sqrt(c ^ 2 + d ^ 2)":"That is the length of the column, not its part along q₁."},steps:["It is the part of the column along q₁.","0.6 × {c} + 0.8 × {d}.","{= 0.6*c+0.8*d}."]},{ask:"Your Gram-Schmidt code gives columns that are not quite at right angles when A has similar columns. What is the cause?",pick:"Rounding errors after near-cancellation",not:[["Matrices with similar columns have no QR","Every matrix has one."],["The columns must be sorted first","Order is not the problem."]],why:"Subtracting nearly equal vectors leaves mostly noise. Subtract step by step or use reflections."},{ask:"Why is QR preferred over AᵀA for least squares?",pick:"It keeps more correct digits",not:[["It needs only half as many steps","It takes about twice as many."],["It avoids all rounding errors","It has some too, only far fewer."]],why:"AᵀA squares the condition number. QR does not."}],build:{title:"Least squares with QR",task:"Return { Q, R, x }. Build Q (same shape as A) and R with modified Gram-Schmidt and positive diagonal entries. Then solve R·x = Qᵀ·b from the bottom up. The columns of A are independent.",fn:"qrSolve(A, b)",example:[[[[3,5],[4,0]],[5,0]],{Q:[[.6,.8],[.8,-.6]],R:[[5,3],[0,4]],x:[0,1]}],more:[[[[1,0],[1,1],[1,2]],[1,3,4]],[[[2]],[6]]],hints:["Work with a list of columns and turn it back into rows at the end.","Modified means: once q is ready, remove its part from all later columns at once.","R[i][j] is the part of column j along q number i."],solution:`const dot = (u, v) => u.reduce((sum, value, index) => sum + value * v[index], 0);
const columns = A[0].map((_, j) => A.map((row) => row[j]));
const n = columns.length;
const R = columns.map(() => new Array(n).fill(0));
for (let i = 0; i < n; i += 1) {
  R[i][i] = Math.sqrt(dot(columns[i], columns[i]));
  columns[i] = columns[i].map((value) => value / R[i][i]);
  for (let j = i + 1; j < n; j += 1) {
    R[i][j] = dot(columns[i], columns[j]);
    columns[j] = columns[j].map((value, row) => value - R[i][j] * columns[i][row]);
  }
}
const x = new Array(n).fill(0);
for (let i = n - 1; i >= 0; i -= 1) x[i] = (dot(columns[i], b) - dot(R[i], x)) / R[i][i];
return { Q: A.map((_, row) => columns.map((column) => column[row])), R, x };
`},drills:{warmups:{"normalize-vector":{task:"Return a vector with the same direction and a length of 1.",hint:"If the vector is 5 long, every coordinate must shrink by the same factor."}},steps:[{title:"Split off the part along q",task:"q has length 1. Return { amount, rest }, where amount is how far v reaches along q and rest is what remains.",fn:"splitAlong(v, q)",example:[[[3,4],[1,0]],{amount:3,rest:[0,4]}],more:[[[2,1],[.6,.8]],[[1,2,2],[0,0,1]]],solution:`const amount = v.reduce((sum, value, i) => sum + value * q[i], 0);
return { amount, rest: v.map((value, i) => value - amount * q[i]) };
`,hint:"The amount is a dot product, because q has length 1.",learned:"The amounts fill R, and the rests become the columns of Q."},{title:"Not quite at right angles",task:"orthonormalPair should turn a and b into two unit vectors at right angles, the first along a. The second one is wrong unless a already has length 1.",fn:"orthonormalPair(a, b)",example:[[[3,4],[5,0]],[[.6,.8],[.8,-.6]]],more:[[[1,0],[1,1]],[[2,0,0],[1,1,1]]],broken:`const dot = (u, v) => u.reduce((sum, value, i) => sum + value * v[i], 0);
const unit = (u) => u.map((value) => value / Math.sqrt(dot(u, u)));
const amount = dot(a, b);
const rest = b.map((value, i) => value - amount * a[i]);
return [unit(a), unit(rest)];
`,solution:`const dot = (u, v) => u.reduce((sum, value, i) => sum + value * v[i], 0);
const unit = (u) => u.map((value) => value / Math.sqrt(dot(u, u)));
const first = unit(a);
const amount = dot(first, b);
const rest = b.map((value, i) => value - amount * first[i]);
return [first, unit(rest)];
`,hint:"The simple formula for the part along a vector needs a vector of length 1.",learned:"Normalise first, subtract second. The order of the two steps matters."},{title:"How good is Q?",task:"Return the largest error in QᵀQ compared with the identity matrix. A perfect Q gives 0.",fn:"orthogonalityError(Q)",example:[[[[1,0],[0,1]]],0],more:[[[[1,.1],[0,1]]],[[[.6,-.8],[.8,.6],[0,.3]]]],solution:`let worst = 0;
for (let i = 0; i < Q[0].length; i += 1) {
  for (let j = 0; j < Q[0].length; j += 1) {
    const entry = Q.reduce((sum, row) => sum + row[i] * row[j], 0);
    worst = Math.max(worst, Math.abs(entry - (i === j ? 1 : 0)));
  }
}
return worst;
`,hint:"Entry (i, j) of QᵀQ is the dot product of column i and column j.",learned:"Run this on your own Gram-Schmidt with nearly equal columns and watch the error grow."}]}}},t=e.pseudoinverse,n=e.pca,a=e.eigenvalue,o=e.svd;export{e as default,a as eigenvalue,n as pca,t as pseudoinverse,o as svd};
