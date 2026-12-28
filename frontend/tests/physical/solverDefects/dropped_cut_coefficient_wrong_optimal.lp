Maximize
  obj: total_obj
Subject To
  raw_ergo_def: 1024 raw_ergo - 17408 n_2 - 5120 n_52 - 5120 n_53 + 20480 n_103 = 33792
  rec_mod_def: 1 rec_mod + 0.005 n_2 + 0.015 n_52 + 0.015 n_53 + 0.05 n_103 = 0
  rec_axis_def: 1 rec_axis - 1000 rec_mod = 0
  weight_def: 1 weight - 0.385 n_2 - 0.12 n_52 - 0.15 n_53 - 1.9 n_103 = 2.392
  c1_source: 1 raw_ergo - 1 c1_smid = 0
  c1_target: 1 capped_ergo - 1 c1_smid = 0
  gear_def: 1 gear_ergo - 1 capped_ergo = 0
  c2_identity: 1 eff_ergo - 1 gear_ergo = 0
  ted_def: - 1 eff_ergo + 3.594199314325873 weight <= -26.211087966464035
  price_def: 1 price_axis - 25344 n_2 - 31296 n_52 - 20880 n_53 - 18676 n_103 = 0
  obj_def: 1 total_obj + 100 rec_axis + 0.00001 price_axis = 0
  gf_in_3: 1 n_52 + 1 n_53 - 1 gf_3_2 = 0
Bounds
  0 <= gf_3_2 <= 1
  -76.10000030343458 <= raw_ergo <= 108.4000003034346
  0 <= capped_ergo <= 100
  -0.5030000007948825 <= rec_mod <= 7.948823321779603e-10
  -503.00000079488257 <= rec_axis <= 7.948823321779604e-7
  0 <= price_axis <= 33451579.000002056
  2.561999969276664 <= weight <= 14.945000030723335
  0 <= c1_smid <= 100
  0 <= gear_ergo <= 100
  0 <= eff_ergo <= 100
  -334.51586948825394 <= total_obj <= 50300.01007948828
Binary
  n_2 n_52 n_53 n_103
End
