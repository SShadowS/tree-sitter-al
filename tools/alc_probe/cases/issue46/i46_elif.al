// expect: * accept
// source: issue #46: an #elif chain
interface IBaseA
{
    procedure A(): Integer;
}

interface IBaseB
{
    procedure B(): Integer;
}

#if X
interface ISplit extends IBaseA
#elif Y
interface ISplit extends IBaseB
#else
interface ISplit extends IBaseA, IBaseB
#endif
{
    procedure S(): Integer;
}
