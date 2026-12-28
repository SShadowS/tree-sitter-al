// expect: * accept
// source: alsem 2026-12-27: the same for a permission set extension
permissionset 50100 "P1" { }
permissionset 50101 "P2" { }
permissionsetextension 50110 "E"
#if A
extends "P1"
#else
extends "P2"
#endif
{
}
