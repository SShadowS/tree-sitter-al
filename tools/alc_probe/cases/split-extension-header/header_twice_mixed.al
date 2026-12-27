// expect: * accept
// source: issue #46 with alsem 2026-12-27: an interface header and a codeunit header, one group each
#if A
interface "I"
#endif
#if not A
codeunit 50110 "C"
#endif
{
}
