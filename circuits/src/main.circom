pragma circom 2.1.0;

include "coupon.circom";

// DEPTH 10 = 1024 households, MAX 5 coupons per proof. Registration script must use the same DEPTH.
component main {public [root, category, period, consortiumId, merchantId, count, nullifier]} = Coupon(10, 5);
