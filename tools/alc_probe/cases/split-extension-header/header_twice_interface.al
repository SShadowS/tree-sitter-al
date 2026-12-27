// expect: * accept
// source: issue #46 with alsem 2026-12-27: an interface header under #if A and again under #if not A
interface "Base"
{
    procedure Q();
}
#if A
interface "I" extends "Base"
#endif
#if not A
interface "I"
#endif
{
    procedure P();
}
